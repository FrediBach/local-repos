// Server entry: resolves bb threads to their checkout and machine, then asks
// this plugin's host worker on that machine to read Local Repos.
import { randomUUID } from 'node:crypto'
import { experimental_BbHttpError, type BbPluginApi } from '@get-bb/plugin-sdk'
import { z } from 'zod'
import { allowedTools, DEFAULT_CREDENTIAL_FILE, DEFAULT_HELPER_URL, DEFAULT_UI_URL, hostContract, rpcContract, type DetectResult, type PanelAction, type PanelRead, type ToolOutcome } from './contract.js'

export { rpcContract }

const DETECT_TTL_MS = 10_000
const HOST_TIMEOUT_MS = 25_000

const loopbackUrl = z.string().refine(value => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && !url.username && !url.password
  } catch { return false }
}, 'Use a plain http loopback address such as http://127.0.0.1:4318.')

export function defineSettings(bb: BbPluginApi) {
  return bb.settings.define({
    helperUrl: { type: 'string', label: 'Helper URL', description: 'Where the Local Repos helper listens on each machine.', default: DEFAULT_HELPER_URL, experimental_schema: loopbackUrl },
    uiUrl: { type: 'string', label: 'Local Repos URL', description: 'Opened by "Open in Local Repos".', default: DEFAULT_UI_URL, experimental_schema: loopbackUrl },
    credentialFile: { type: 'string', label: 'Credential file', description: 'Owner-only MCP client file on each machine: {"url": "http://127.0.0.1:4318/mcp", "token": "…"}.', default: DEFAULT_CREDENTIAL_FILE, experimental_schema: z.string().min(1).max(4096) },
    appearance: { type: 'select', label: 'Appearance', options: ['local-repos', 'bb'], experimental_optionLabels: { 'local-repos': 'Local Repos palette', bb: 'Match bb theme' }, default: 'local-repos' },
    alwaysShowTab: { type: 'boolean', label: 'Always show the tab', description: 'Show the Local Repos tab even when the helper is not running.', default: false },
  })
}

type Environment = { hostId: string; path: string | null }
type Tool = typeof allowedTools[number]

const APPLY_TOOLS = { 'package-update': 'apply_package_update', 'vulnerability-fix': 'apply_vulnerability_fix', 'dependency-cleanup': 'delete_node_modules' } as const

/** Map a panel intent to exactly one MCP tool call. Request IDs are generated here, never by the client. */
export function actionCall(projectId: string, action: PanelAction): [Tool, Record<string, unknown>] {
  const requestId = `bb-${randomUUID()}`
  switch (action.type) {
    case 'check': return action.check === 'remoteActivity' ? ['check_remote_activity', { projectId, requestId }] : ['run_check', { projectId, check: action.check, requestId }]
    case 'preview': return ['capture_preview', { projectId, source: action.source, requestId }]
    case 'dev-start': return ['start_dev_server', { projectId, requestId }]
    case 'dev-stop': return ['stop_dev_server', { projectId, processGeneration: action.processGeneration, requestId }]
    case 'prepare':
      if (action.kind === 'package-update') return ['prepare_package_update', { projectId, level: action.level, requestId }]
      if (action.kind === 'vulnerability-fix') return ['prepare_vulnerability_fix', { projectId, finding: action.finding, requestId }]
      return ['prepare_dependency_cleanup', { projectId, requestId }]
    case 'apply': return [APPLY_TOOLS[action.kind], { planId: action.planId, requestId, ...(action.kind === 'dependency-cleanup' ? { confirm: true } : {}) }]
  }
}

export function readCall(projectId: string, read: PanelRead): [Tool, Record<string, unknown>] {
  const cursor = 'cursor' in read && read.cursor ? { cursor: read.cursor } : {}
  switch (read.type) {
    case 'report': return ['get_report', read.kind === 'storage' ? { projectId, kind: 'storage' } : { projectId, kind: read.kind, limit: 25, ...cursor }]
    case 'dependencies': return ['list_dependencies', { projectId, limit: 100, ...cursor }]
    case 'readme': return ['read_readme', { projectId, ...cursor }]
    case 'history': return ['get_git_history', { projectId, section: read.section, ...cursor }]
    case 'dev-logs': return ['read_dev_logs', { projectId, ...cursor }]
    case 'code-metrics': return ['get_code_metrics', { projectId }]
    case 'documents': return ['list_documents', { projectId }]
    case 'document': return ['read_document', { projectId, path: read.path, ...cursor }]
  }
}

export default function plugin(bb: BbPluginApi) {
  const settings = defineSettings(bb)
  const host = bb.hosts.experimental_client({ contract: hostContract })
  const detected = new Map<string, { at: number; value: Promise<DetectResult> }>()
  settings.onChange(() => { detected.clear(); bb.rpc.experimental_invalidateAll() })

  async function environment(environmentId: string): Promise<Environment | undefined> {
    try {
      const value = await bb.sdk.environments.get({ environmentId })
      return { hostId: value.hostId, path: value.path }
    } catch (error) {
      if (error instanceof experimental_BbHttpError && error.status === 404) return undefined
      throw error
    }
  }

  /** Cache per machine so hidden tabs on many threads probe the helper once. */
  function detect(hostId: string, helperUrl: string) {
    const key = `${hostId}\0${helperUrl}`
    const cached = detected.get(key)
    if (cached && Date.now() - cached.at < DETECT_TTL_MS) return cached.value
    const value = host.call('detect', { helperUrl }, { hostId, timeoutMs: 5000 })
    detected.set(key, { at: Date.now(), value })
    value.catch(() => detected.delete(key))
    return value
  }

  async function tool(environmentId: string, name: Tool, args: Record<string, unknown>): Promise<ToolOutcome> {
    const [env, values] = await Promise.all([environment(environmentId), settings.get()])
    if (!env?.path) return { ok: false, code: 'NO_WORKSPACE', message: 'This thread has no local checkout.' }
    try {
      return await host.call('tool', { helperUrl: values.helperUrl, credentialFile: values.credentialFile, name, args }, { hostId: env.hostId, timeoutMs: HOST_TIMEOUT_MS })
    } catch (error) {
      bb.log.warn(`Local Repos ${name} failed on the host: ${error instanceof Error ? error.message : String(error)}`)
      return { ok: false, code: 'HOST_UNAVAILABLE', message: 'The machine running this thread did not answer.' }
    }
  }

  bb.rpc.register(rpcContract, {
    async act({ environmentId, projectId, action }) {
      const [name, args] = actionCall(projectId, action)
      const outcome = await tool(environmentId, name, args)
      // Effects change what the panel shows; reads of this environment refresh once the operation ends.
      if (outcome.ok) bb.rpc.experimental_invalidate([`environment:${environmentId}`])
      return outcome
    },
    async operation({ environmentId, operationId, cancel }) {
      const status = await tool(environmentId, cancel ? 'cancel_operation' : 'get_operation', { operationId })
      if (!status.ok) return status
      const operation = status.data as { finishedAt?: string; resultAvailable?: boolean }
      if (!operation.finishedAt || !operation.resultAvailable) return { ok: true as const, operation: status.data }
      bb.rpc.experimental_invalidate([`environment:${environmentId}`])
      const result = await tool(environmentId, 'get_operation_result', { operationId, limit: 25 })
      return { ok: true as const, operation: status.data, ...(result.ok ? { rows: (result.data as { rows?: unknown }).rows ?? null } : {}) }
    },
    read({ environmentId, projectId, read }) {
      const [name, args] = readCall(projectId, read)
      return tool(environmentId, name, args)
    },
    async preview({ environmentId, projectId }) {
      const [env, values] = await Promise.all([environment(environmentId), settings.get()])
      if (!env?.path) return {}
      try { return await host.call('preview', { helperUrl: values.helperUrl, credentialFile: values.credentialFile, projectId }, { hostId: env.hostId, timeoutMs: HOST_TIMEOUT_MS }) }
      catch { return {} }
    },
    async detect({ environmentId }) {
      const [env, values] = await Promise.all([environment(environmentId), settings.get()])
      if (!env?.path) return { visible: false, state: 'no-workspace' as const }
      try {
        const { state } = await detect(env.hostId, values.helperUrl)
        return { visible: values.alwaysShowTab || state === 'online', state }
      } catch {
        return { visible: values.alwaysShowTab, state: 'host-unavailable' as const }
      }
    },
    async projectView({ environmentId }) {
      const [env, values] = await Promise.all([environment(environmentId), settings.get()])
      if (!env?.path) return { workspace: 'no-workspace' as const, uiUrl: values.uiUrl }
      try {
        const result = await host.call('projectView', { helperUrl: values.helperUrl, credentialFile: values.credentialFile, path: env.path }, { hostId: env.hostId, timeoutMs: HOST_TIMEOUT_MS })
        return { workspace: 'ready' as const, result, uiUrl: values.uiUrl }
      } catch (error) {
        bb.log.warn(`Local Repos host read failed: ${error instanceof Error ? error.message : String(error)}`)
        return { workspace: 'host-unavailable' as const, uiUrl: values.uiUrl }
      }
    },
    async connectionCheck() {
      const values = await settings.get()
      const hosts = (await bb.sdk.hosts.list()).slice(0, 64)
      return {
        hosts: await Promise.all(hosts.map(async entry => {
          const base = { hostId: entry.id, name: entry.name, online: entry.status === 'connected' }
          if (!base.online) return base
          try {
            return { ...base, result: await host.call('connection', { helperUrl: values.helperUrl, credentialFile: values.credentialFile }, { hostId: entry.id, timeoutMs: HOST_TIMEOUT_MS }) }
          } catch { return { ...base, online: false } }
        })),
      }
    },
  })
}
