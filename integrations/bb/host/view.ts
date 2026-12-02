import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import type { z } from 'zod'
import { allowedTools, type HelperInfo, type ProjectView, type ReportKind, type ReportRow, type ToolOutcome, type ViewResult } from '../contract.js'
type AllowedTool = typeof allowedTools[number]
import { CredentialError, readCredential } from './credential.js'
import { detectHelper, helperBase, mcpEnabled } from './detect.js'
import { reportHeadline } from './headlines.js'
import { LocalReposMcp, McpCallError } from './mcp.js'
import * as m from './mcp-schemas.js'

const exec = promisify(execFile)
const INFO_TTL_MS = 30_000

interface Session { mcp: LocalReposMcp; info?: { value: HelperInfo; at: number } }
const sessions = new Map<string, Session>()

export function disposeSessions() {
  for (const session of sessions.values()) session.mcp.reset()
  sessions.clear()
}

const now = () => new Date().toISOString()
const result = (state: ViewResult['state'], message?: string, extra: Partial<ViewResult> = {}): ViewResult => ({ state, ...(message ? { message } : {}), ...extra, readAt: now() })

async function session(helperUrl: string, credentialFile: string): Promise<Session> {
  const credential = await readCredential(credentialFile)
  if (credential.url.origin !== helperBase(helperUrl).origin) throw new CredentialError(`The credential file points at ${credential.url.origin}, not the configured helper ${helperBase(helperUrl).origin}.`)
  const key = createHash('sha256').update(`${credential.url.href}\0${credential.token}`).digest('hex')
  let current = sessions.get(key)
  if (!current) {
    // A changed credential replaces older sessions for the same endpoint.
    for (const [other, value] of sessions) if (value.mcp.credential.url.href === credential.url.href) { value.mcp.reset(); sessions.delete(other) }
    current = { mcp: new LocalReposMcp(credential) }
    sessions.set(key, current)
  }
  return current
}

async function helperInfo(current: Session): Promise<HelperInfo> {
  if (current.info && Date.now() - current.info.at < INFO_TTL_MS) return current.info.value
  const { data } = await current.mcp.call('get_server_info')
  const info = m.serverInfo.parse(data)
  const value: HelperInfo = {
    helperInstanceId: info.helperInstanceId,
    appVersion: info.appVersion,
    capabilities: info.capabilities,
    supportedChecks: info.supportedChecks.filter((check): check is ReportKind => ['storage', 'audit', 'outdated', 'unused', 'reactDoctor', 'lighthouse'].includes(check)),
    contentDisclosure: info.contentDisclosure,
    resolvePath: await current.mcp.hasTool('resolve_path'),
    tools: (await current.mcp.toolNames()).slice(0, 64),
  }
  // A restarted helper has a new identity and none of the old registrations.
  if (current.info && current.info.value.helperInstanceId !== value.helperInstanceId) current.mcp.reset()
  current.info = { value, at: Date.now() }
  return value
}

/** Shared checks for both the panel and the settings connection check. */
async function connect(helperUrl: string, credentialFile: string): Promise<{ session: Session; info: HelperInfo } | ViewResult> {
  const detected = await detectHelper(helperUrl)
  if (detected.state === 'helper-offline') return result('helper-offline', 'Local Repos is not running on this machine.')
  if (detected.state === 'not-local-repos') return result('not-local-repos', 'Something else is listening on the Local Repos helper port.')
  if (!await mcpEnabled(helperUrl)) return result('mcp-disabled', 'The helper is running without MCP access. Start it with LOCAL_REPOS_MCP_CONFIG.')
  let current: Session
  try { current = await session(helperUrl, credentialFile) }
  catch (error) { return result('no-credential', error instanceof CredentialError ? error.message : 'The credential file cannot be read.') }
  try { return { session: current, info: await helperInfo(current) } }
  catch (error) { return failure(error) }
}

function failure(error: unknown, helper?: HelperInfo): ViewResult {
  if (error instanceof McpCallError) {
    if (error.code === 'UNAUTHORIZED') return result('unauthorized', 'The helper rejected the credential. Restart the helper after editing its MCP configuration.', { helper })
    if (error.code === 'PATH_OUTSIDE_ROOTS') return result('outside-roots', 'This checkout is not inside a folder shared with bb in the Local Repos MCP configuration.', { helper })
    return result('error', error.message, { helper })
  }
  return result('error', error instanceof Error ? error.message : 'Unexpected failure.', { helper })
}

export async function connectionView(helperUrl: string, credentialFile: string): Promise<ViewResult> {
  const connected = await connect(helperUrl, credentialFile)
  return 'state' in connected ? connected : result('ready', undefined, { helper: connected.info })
}

/** The main checkout of a linked Git worktree, read with hooks and prompts disabled. */
export async function mainCheckout(directory: string): Promise<string | undefined> {
  try {
    const { stdout } = await exec('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: directory, timeout: 5000, maxBuffer: 64 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_COMMON_DIR: undefined, GIT_INDEX_FILE: undefined },
    })
    const common = stdout.trim()
    if (path.basename(common) !== '.git') return undefined
    const main = path.dirname(common)
    return main === await realpath(directory).catch(() => directory) ? undefined : main
  } catch { return undefined }
}

type Resolved = { projectId: string; relativePath: string; exact: boolean } | ViewResult

async function resolveOnce(mcp: LocalReposMcp, info: HelperInfo, directory: string): Promise<Resolved> {
  if (info.resolvePath) {
    const resolved = m.resolvedPath.parse((await mcp.call('resolve_path', { path: directory })).data)
    if (resolved.status === 'matched') return resolved
    return resolved.status === 'not-scanned'
      ? result('not-scanned', 'Local Repos has not scanned the folder that contains this checkout since the helper started.', { helper: info })
      : result('not-found', 'Local Repos found no project at this path. Rescan the folder in Local Repos.', { helper: info })
  }
  // Older helpers: only an exact project root can be matched, through the documented ID rule.
  const canonical = await realpath(directory)
  const projectId = createHash('sha256').update(canonical).digest('hex').slice(0, 20)
  try {
    const detail = m.projectDetail.parse((await mcp.call('get_project', { projectId })).data)
    return { projectId, relativePath: detail.rootMemberships[0]?.relativePath ?? '.', exact: true }
  } catch (error) {
    if (error instanceof McpCallError && error.code === 'PROJECT_NOT_FOUND') return result('not-found', 'No Local Repos project starts at this folder. Update Local Repos to match folders inside projects.', { helper: info })
    throw error
  }
}

async function resolve(mcp: LocalReposMcp, info: HelperInfo, directory: string): Promise<Resolved & { match?: ProjectView['match'] }> {
  let first: Resolved
  try { first = await resolveOnce(mcp, info, directory) }
  catch (error) {
    if (!(error instanceof McpCallError && error.code === 'PATH_OUTSIDE_ROOTS')) throw error
    first = failure(error, info)
  }
  if (!('state' in first)) return { ...first, match: first.exact ? 'exact' : 'inside' }
  if (first.state !== 'outside-roots' && first.state !== 'not-found') return first
  // bb-managed worktrees usually live outside the user's roots: fall back to their main checkout.
  const main = await mainCheckout(directory)
  if (!main) return first
  try {
    const second = await resolveOnce(mcp, info, main)
    return 'state' in second ? first : { ...second, match: 'main-checkout' }
  } catch { return first }
}

const optional = async <T>(work: () => Promise<T>): Promise<T | undefined> => {
  try { return await work() } catch { return undefined }
}

function reportRow(summary: z.infer<typeof m.reportSummary>): ReportRow {
  return {
    kind: summary.kind,
    availability: summary.availability,
    freshness: summary.freshness,
    completeness: summary.completeness,
    ...(summary.measuredAt ? { measuredAt: summary.measuredAt } : {}),
    ...(summary.lastAttempt ? { lastAttempt: { status: summary.lastAttempt.status, at: summary.lastAttempt.at } } : {}),
    ...(summary.invalidation ? { invalidationReason: summary.invalidation.reason } : {}),
    tone: summary.availability === 'invalidated' || summary.lastAttempt?.status === 'failed' ? 'warning' : 'neutral',
  }
}

export async function projectView(helperUrl: string, credentialFile: string, directory: string): Promise<ViewResult> {
  const connected = await connect(helperUrl, credentialFile)
  if ('state' in connected) return connected
  const { session: { mcp }, info } = connected
  try {
    const resolved = await resolve(mcp, info, directory)
    if ('state' in resolved) return resolved
    const { projectId } = resolved
    const detail = m.projectDetail.parse((await mcp.call('get_project', { projectId })).data)
    const git = info.capabilities.includes('git')
    const remote = info.tools.includes('get_remote_activity') ? await optional(async () => m.remoteActivity.parse((await mcp.call('get_remote_activity', { projectId })).data)) : undefined
    const [push, history, dev, findings, scripts, reports] = await Promise.all([
      git ? optional(async () => m.pushStatus.parse((await mcp.call('get_push_status', { projectId })).data)) : undefined,
      git ? optional(async () => m.history.parse((await mcp.call('get_git_history', { projectId, section: 'commits' })).data)) : undefined,
      optional(async () => m.devStatus.parse((await mcp.call('get_dev_status', { projectId })).data)),
      optional(async () => m.findings.parse((await mcp.call('list_findings', { projectId, limit: 5 })).data)),
      optional(async () => m.scripts.parse((await mcp.call('list_scripts', { projectId, limit: 25 })).data)),
      Promise.all(detail.reports.map(async summary => {
        const row = reportRow(summary)
        if (summary.availability !== 'available') return row
        const view = await optional(async () => m.reportView.parse((await mcp.call('get_report', summary.kind === 'storage' ? { projectId, kind: 'storage' } : { projectId, kind: summary.kind, limit: 1 })).data))
        if (!view) return row
        const headline = reportHeadline(view)
        return { ...row, ...headline, tone: row.tone === 'warning' && headline.tone !== 'danger' ? 'warning' : headline.tone }
      })),
    ])
    const project: ProjectView = {
      id: detail.id,
      name: detail.name,
      description: detail.description,
      stack: detail.stack.slice(0, 30),
      ...(detail.packageManager ? { packageManager: detail.packageManager } : {}),
      relativePath: resolved.relativePath,
      match: resolved.match ?? 'exact',
      ...(detail.gitContext ? { worktreeRole: detail.gitContext.role } : {}),
      ...(detail.version ? { version: detail.version } : {}),
      ...(detail.origin ? { origin: detail.origin } : {}),
      ...(detail.author ? { author: detail.author } : {}),
      ...(detail.license ? { license: detail.license } : {}),
      ...(detail.homepage ? { homepage: detail.homepage } : {}),
      ...(detail.aiInstructionFiles?.length ? { aiInstructionFiles: detail.aiInstructionFiles.slice(0, 20) } : {}),
      ...(detail.relatedProjectIds?.length ? { relatedCount: detail.relatedProjectIds.length } : {}),
      ...(detail.repository && detail.repository.worktrees.length > 1 ? { worktrees: detail.repository.worktrees.slice(0, 50).map(tree => ({ projectId: tree.projectId, role: tree.role, ...(tree.branch ? { branch: tree.branch } : {}), ...(tree.dirty !== undefined ? { dirty: tree.dirty } : {}), ...(tree.path ? { path: tree.path } : {}) })) } : {}),
      scannedAt: detail.scannedAt,
      ...(git || detail.git ? {
        git: {
          ...(detail.git?.branch ? { branch: detail.git.branch } : {}),
          ...(push?.available ? { dirty: push.dirty, unpushedCommits: push.unpushedCommits, hasOrigin: push.hasOrigin, originRefsKnown: push.originRefsKnown } : detail.git?.dirty !== undefined ? { dirty: detail.git.dirty } : {}),
          recentCommits: history?.available ? history.rows.items.slice(0, 5).map(commit => ({ hash: commit.hash, message: commit.message.split('\n')[0]!, author: commit.author, committedAt: commit.committedAt })) : [],
        },
      } : {}),
      dev: dev ?? { status: detail.devStatus },
      ...(detail.preview ? { preview: { capturedAt: detail.preview.capturedAt, source: detail.preview.source } } : {}),
      ...(remote ? { remoteActivity: remote } : {}),
      reports: reports as ReportRow[],
      ...(findings ? { findings: { total: findings.rows.total, items: findings.rows.items.slice(0, 5) } } : {}),
      ...(scripts ? { scripts: { total: scripts.total, items: scripts.items.slice(0, 25) } } : {}),
    }
    return result('ready', undefined, { helper: info, project })
  } catch (error) {
    return failure(error, info)
  }
}

/** Call one allowlisted MCP tool after the same connection checks as the panel. */
export async function callTool(helperUrl: string, credentialFile: string, name: AllowedTool, args: Record<string, unknown>): Promise<ToolOutcome> {
  if (!allowedTools.includes(name)) return { ok: false, code: 'TOOL_NOT_ALLOWED', message: 'The panel cannot call this tool.' }
  const connected = await connect(helperUrl, credentialFile)
  if ('state' in connected) return { ok: false, code: connected.state.toUpperCase().replaceAll('-', '_'), message: connected.message ?? 'Local Repos is not available.' }
  try {
    const { data } = await connected.session.mcp.call(name, args)
    return { ok: true, data: data ?? null }
  } catch (error) {
    if (error instanceof McpCallError) return { ok: false, code: error.code, message: error.message }
    return { ok: false, code: 'OPERATION_FAILED', message: error instanceof Error ? error.message : 'The request failed.' }
  }
}

export async function previewImage(helperUrl: string, credentialFile: string, projectId: string) {
  const connected = await connect(helperUrl, credentialFile)
  if ('state' in connected || !connected.info.contentDisclosure) return {}
  return await connected.session.mcp.readBlob(`local-repos://v1/projects/${projectId}/preview`) ?? {}
}
