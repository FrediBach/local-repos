import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { constants, existsSync } from 'node:fs'
import { access, chmod, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { BbIntegrationSetupResult, BbIntegrationStatus, ScanProgressReporter } from '../src/types'
import type { HelperApplication } from './application'
import type { McpPolicyHolder } from './mcp/http'
import { loadPolicy, readProtectedJson } from './mcp/policy'
import { HelperError, isWithin } from './scanner'

const execFileAsync = promisify(execFile)

export const BB_CLIENT_ID = 'bb'
export const BB_PLUGIN_ID = 'local-repos'
const DEFAULT_BB_URL = 'http://127.0.0.1:38886'
/** Grants per setup choice. Full control still applies maintenance only after a reviewed plan is confirmed in bb. */
export const BB_ACCESS = {
  read: { capabilities: ['read', 'git'], maintenanceAutomation: [], discloseContent: false },
  full: {
    capabilities: ['read', 'discovery', 'git', 'analysis', 'network', 'project-execution', 'preview', 'development', 'maintenance'],
    maintenanceAutomation: ['package-update', 'vulnerability-fix', 'dependency-cleanup'],
    discloseContent: true,
  },
} as const
export type BbAccess = keyof typeof BB_ACCESS

function accessOf(principal: { capabilities: readonly string[]; maintenanceAutomation?: readonly string[]; discloseContent: boolean }): BbIntegrationStatus['mcp']['access'] {
  for (const [name, grant] of Object.entries(BB_ACCESS) as [BbAccess, typeof BB_ACCESS[BbAccess]][]) {
    const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(value => b.includes(value))
    if (same(principal.capabilities, grant.capabilities) && same(principal.maintenanceAutomation ?? [], grant.maintenanceAutomation) && principal.discloseContent === grant.discloseContent) return name
  }
  return 'custom'
}
const PROBE_TIMEOUT_MS = 1500

/** Where Local Repos looks for an MCP policy when LOCAL_REPOS_MCP_CONFIG is unset. */
export function defaultMcpConfigPath(home = os.homedir()) {
  return path.join(home, '.config', 'local-repos', 'mcp.json')
}

export function resolveMcpConfigPath(env: NodeJS.ProcessEnv = process.env, home = os.homedir()) {
  return env.LOCAL_REPOS_MCP_CONFIG || defaultMcpConfigPath(home)
}

const configSchema = z.object({
  enabled: z.literal(true),
  roots: z.array(z.string()),
  clients: z.array(z.object({ id: z.string(), token: z.string(), roots: z.array(z.string()) }).passthrough()),
}).passthrough()
type McpConfig = z.infer<typeof configSchema>

export type CommandRunner = (command: string, args: string[], options: { cwd?: string; timeout: number }) => Promise<{ stdout: string }>
const runCommand: CommandRunner = (command, args, options) => execFileAsync(command, args, { ...options, maxBuffer: 1024 * 1024, shell: false, env: { ...process.env, NO_COLOR: '1' } })

export interface BbIntegrationOptions {
  home?: string
  env?: NodeJS.ProcessEnv
  /** The plugin source in this checkout. */
  pluginDirectory?: string
  helperPort?: number
  run?: CommandRunner
}

const loopbackHttp = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && !url.username && !url.password ? url.origin : undefined
  } catch { return undefined }
}

/** Compare dotted numeric versions; prerelease suffixes are ignored. */
export function versionAtLeast(version: string, minimum: string) {
  const parts = (value: string) => value.split('-')[0]!.split('.').map(part => Number.parseInt(part, 10) || 0)
  const [a, b] = [parts(version), parts(minimum)]
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0)
  }
  return true
}

const display = (file: string, home: string) => isWithin(home, file) ? `~/${path.relative(home, file)}` : file

/**
 * Sets up the bb plugin for this helper: an MCP client and credential for bb,
 * a live policy reload, plugin dependencies, and installation through bb's CLI.
 * Every path and command is fixed by the helper; requests only choose which
 * scanned root to share.
 */
export class BbIntegration {
  private readonly home: string
  private readonly env: NodeJS.ProcessEnv
  private readonly run: CommandRunner
  private readonly helperPort: number
  readonly pluginDirectory: string
  private busy = false

  constructor(private readonly application: HelperApplication, private readonly mcp: McpPolicyHolder, options: BbIntegrationOptions = {}) {
    this.home = options.home ?? os.homedir()
    this.env = options.env ?? process.env
    this.run = options.run ?? runCommand
    this.helperPort = options.helperPort ?? 4318
    this.pluginDirectory = options.pluginDirectory ?? fileURLToPath(new URL('../integrations/bb', import.meta.url))
  }

  get mcpConfigPath() { return resolveMcpConfigPath(this.env, this.home) }
  get credentialPath() { return path.join(this.home, '.config', 'local-repos', 'bb-client.json') }
  private get dataDir() { return this.env.BB_DATA_DIR || path.join(this.home, '.bb') }
  private get launcher() { return path.join(this.dataDir, 'bin', process.platform === 'win32' ? 'bb.cmd' : 'bb') }

  private async requiredVersion() {
    try {
      const manifest = JSON.parse(await readFile(path.join(this.pluginDirectory, 'package.json'), 'utf8')) as { engines?: { bb?: string } }
      return manifest.engines?.bb?.replace(/^>=\s*/, '') ?? '0'
    } catch { return '0' }
  }

  private async serverUrl() {
    try {
      const runtime = JSON.parse(await readFile(path.join(this.dataDir, 'bb-app-runtime.json'), 'utf8')) as { serverUrl?: unknown }
      if (typeof runtime.serverUrl === 'string') return loopbackHttp(runtime.serverUrl) ?? DEFAULT_BB_URL
    } catch { /* not started by a launcher that records it */ }
    return loopbackHttp(this.env.BB_SERVER_URL ?? '') ?? DEFAULT_BB_URL
  }

  private async bbJson<T>(url: string, pathname: string): Promise<T | undefined> {
    try {
      const response = await fetch(new URL(pathname, url), { redirect: 'error', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
      return response.ok ? await response.json() as T : undefined
    } catch { return undefined }
  }

  async status(): Promise<BbIntegrationStatus> {
    const requiredVersion = await this.requiredVersion()
    const launcher = await access(this.launcher, constants.X_OK).then(() => true, () => false)
    const url = await this.serverUrl()
    const version = await this.bbJson<{ currentVersion?: string }>(url, '/api/v1/system/version')
    const running = typeof version?.currentVersion === 'string'
    const bb: BbIntegrationStatus['bb'] = {
      state: running ? 'running' : launcher ? 'not-running' : 'not-installed',
      ...(running ? { version: version!.currentVersion } : {}),
      requiredVersion,
      compatible: running && versionAtLeast(version!.currentVersion!, requiredVersion),
    }

    const available = existsSync(path.join(this.pluginDirectory, 'package.json'))
    let plugin: BbIntegrationStatus['plugin'] = { available, state: 'unknown' }
    if (running) {
      const list = await this.bbJson<{ plugins?: { id: string; rootDir?: string; enabled?: boolean; status?: string; statusDetail?: string | null }[] }>(url, '/api/v1/plugins')
      const entry = list?.plugins?.find(item => item.id === BB_PLUGIN_ID)
      const own = await realpath(this.pluginDirectory).catch(() => this.pluginDirectory)
      if (list && !entry) plugin = { available, state: 'not-installed' }
      else if (entry) {
        const sameSource = !!entry.rootDir && await realpath(entry.rootDir).then(value => value === own, () => false)
        const state = !sameSource ? 'other-source' : entry.enabled === false || entry.status === 'disabled' ? 'disabled' : entry.status === 'running' ? 'running' : 'failed'
        plugin = { available, state, ...(entry.statusDetail ? { detail: entry.statusDetail } : {}) }
      }
    }

    const principal = this.mcp.current?.clients.find(client => client.principal.id === BB_CLIENT_ID)?.principal
    const credential = existsSync(this.credentialPath)
    const mcp = { enabled: !!this.mcp.current, configPath: display(this.mcpConfigPath, this.home), client: !!principal, roots: principal?.roots.map(root => root.directory) ?? [], ...(principal ? { access: accessOf(principal) } : {}) }
    return {
      bb, plugin, mcp,
      credential: { present: credential, path: display(this.credentialPath, this.home) },
      ready: bb.compatible && plugin.state === 'running' && mcp.client && credential,
    }
  }

  /** Read the existing policy file, or start an empty one. Refuses unsafe existing files instead of replacing them. */
  private async readConfig(): Promise<McpConfig | undefined> {
    if (!existsSync(this.mcpConfigPath)) return undefined
    let raw: unknown
    try { raw = await readProtectedJson(this.mcpConfigPath) }
    catch (error) { throw new HelperError(`Cannot update ${display(this.mcpConfigPath, this.home)}: ${error instanceof Error ? error.message : 'unreadable file'}`, 409) }
    const parsed = configSchema.safeParse(raw)
    if (!parsed.success) throw new HelperError(`${display(this.mcpConfigPath, this.home)} is not a valid Local Repos MCP configuration. Fix or move it, then try again.`, 409)
    return parsed.data
  }

  private async writePrivate(file: string, value: unknown) {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
    try {
      await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
      await chmod(temporary, 0o600)
      await rename(temporary, file)
    } finally {
      await rm(temporary, { force: true })
    }
  }

  private async configureMcp(root: string, access: BbAccess, changes: string[]) {
    const existing = await this.readConfig()
    const config: McpConfig = existing ? structuredClone(existing) : { enabled: true, roots: [], clients: [] }
    const previous = config.clients.find(client => client.id === BB_CLIENT_ID)
    // Keep a working token so other machines' credential files stay valid.
    const token = previous && /^[a-zA-Z0-9_-]{43,128}$/.test(previous.token) ? previous.token : randomBytes(32).toString('base64url')
    if (!config.roots.includes(root)) config.roots = [...config.roots, root]
    const client = { ...(previous ?? {}), id: BB_CLIENT_ID, token, roots: [...new Set([...(previous?.roots ?? []), root])], capabilities: [...BB_ACCESS[access].capabilities], maintenanceAutomation: [...BB_ACCESS[access].maintenanceAutomation], discloseContent: BB_ACCESS[access].discloseContent }
    config.clients = [...config.clients.filter(other => other.id !== BB_CLIENT_ID), client]
    const policyChanged = JSON.stringify(existing) !== JSON.stringify(config)
    if (policyChanged) {
      // Validate before replacing the active file: loadPolicy enforces location, grants and roots.
      const candidate = `${this.mcpConfigPath}.candidate`
      try {
        await this.writePrivate(candidate, config)
        await loadPolicy(candidate)
      } catch (error) {
        throw new HelperError(`The updated MCP configuration was not valid: ${error instanceof Error ? error.message : 'unknown error'}`, 409)
      } finally {
        await rm(candidate, { force: true })
      }
      await this.writePrivate(this.mcpConfigPath, config)
      changes.push(existing ? `Gave the bb client ${access === 'full' ? 'full control of' : 'read-only access to'} ${root} in ${display(this.mcpConfigPath, this.home)}.` : `Created ${display(this.mcpConfigPath, this.home)} with a bb client for ${root} (${access === 'full' ? 'full control' : 'read-only'}).`)
    }
    const credential = { url: `http://127.0.0.1:${this.helperPort}/mcp`, token }
    const current = await readProtectedJson(this.credentialPath).catch(() => undefined)
    if (JSON.stringify(current) !== JSON.stringify(credential)) {
      await this.writePrivate(this.credentialPath, credential)
      changes.push(`Wrote the bb credential to ${display(this.credentialPath, this.home)}.`)
    }
    if (policyChanged || !this.mcp.current) {
      this.mcp.set(await loadPolicy(this.mcpConfigPath))
      changes.push('Enabled MCP access in the running helper.')
    }
  }

  private async installDependencies(changes: string[]) {
    const lock = path.join(this.pluginDirectory, 'package-lock.json')
    const installed = path.join(this.pluginDirectory, 'node_modules', '.package-lock.json')
    const fresh = await Promise.all([stat(lock), stat(installed)]).then(([a, b]) => b.mtimeMs >= a.mtimeMs, () => false)
    if (fresh) return
    try {
      await this.run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: this.pluginDirectory, timeout: 300_000 })
    } catch {
      throw new HelperError('Installing the plugin dependencies failed. Run npm ci in integrations/bb to see the error.', 500)
    }
    changes.push('Installed the plugin dependencies.')
  }

  private async installPlugin(changes: string[]) {
    try {
      await this.run(this.launcher, ['plugin', 'install', this.pluginDirectory, '--yes', '--json'], { cwd: this.pluginDirectory, timeout: 600_000 })
    } catch (error) {
      const output = (error as { stdout?: string; stderr?: string }).stderr?.trim().split('\n').slice(-3).join(' ')
      throw new HelperError(`bb could not install the plugin.${output ? ` ${output.slice(0, 400)}` : ''}`, 502)
    }
    changes.push('Installed the Local Repos plugin in bb.')
  }

  /** Share one scanned root with bb and install the plugin. Safe to run again. */
  async setup(rootPath: unknown, accessInput: unknown = 'read', onProgress?: ScanProgressReporter): Promise<BbIntegrationSetupResult> {
    if (accessInput !== 'read' && accessInput !== 'full') throw new HelperError('Choose read-only or full access.')
    const access: BbAccess = accessInput
    if (typeof rootPath !== 'string' || !path.isAbsolute(rootPath)) throw new HelperError('Connect a folder through the local helper first.')
    const canonical = await realpath(rootPath).catch(() => undefined)
    const root = canonical && [...this.application.roots.values()].find(snapshot => snapshot.directory === canonical)
    if (!root) throw new HelperError('Scan this folder with the local helper before sharing it with bb.', 409)
    if (this.busy) throw new HelperError('bb setup is already running.', 409)
    this.busy = true
    const changes: string[] = []
    try {
      onProgress?.({ phase: 'Checking bb' })
      const before = await this.status()
      if (!before.plugin.available) throw new HelperError('This Local Repos checkout does not include integrations/bb.', 409)
      if (before.bb.state === 'not-installed') throw new HelperError('bb is not installed on this computer. Install the bb desktop app or run npx bb-app, then try again.', 409)
      if (before.bb.state === 'not-running') throw new HelperError('bb is not running. Start bb, then try again.', 409)
      if (!before.bb.compatible) throw new HelperError(`bb ${before.bb.version} is too old for the plugin. Update bb to ${before.bb.requiredVersion} or newer, then try again.`, 409)

      onProgress?.({ phase: 'Configuring MCP access', detail: access === 'full' ? 'Granting bb full control for this folder.' : 'Granting bb read-only access for this folder.' })
      await this.configureMcp(root.directory, access, changes)
      onProgress?.({ phase: 'Installing plugin dependencies', detail: 'This can take a minute the first time.' })
      await this.installDependencies(changes)
      onProgress?.({ phase: 'Installing the plugin in bb', detail: 'bb builds the plugin; the first build downloads its toolchain.' })
      await this.installPlugin(changes)
      onProgress?.({ phase: 'Checking the result' })
      return { status: await this.status(), changes }
    } finally {
      this.busy = false
    }
  }
}
