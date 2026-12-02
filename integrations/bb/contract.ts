// Shared contracts for the bb frontend, the bb server entry, and the host worker.
// Keep this module free of Node and browser APIs: all three entries import it.
import { defineRpcContract } from '@get-bb/plugin-sdk'
import { z } from 'zod'

export const DEFAULT_HELPER_URL = 'http://127.0.0.1:4318'
export const DEFAULT_UI_URL = 'http://127.0.0.1:5180'
export const DEFAULT_CREDENTIAL_FILE = '~/.config/local-repos/bb-client.json'

const text = z.string().max(4096)

/** Connection states, in the order the host worker checks them. */
export const connectionState = z.enum([
  'helper-offline', // nothing answers /api/health
  'not-local-repos', // something answers, but not the Local Repos helper
  'mcp-disabled', // helper runs without LOCAL_REPOS_MCP_CONFIG
  'no-credential', // client credential file missing or unsafe
  'unauthorized', // helper rejected the credential
  'outside-roots', // path is not inside a folder shared with this client
  'not-scanned', // shared root has not been scanned since the helper started
  'not-found', // scanned, but no project contains this path
  'ready',
  'error', // unexpected failure; message explains
])
export type ConnectionState = z.infer<typeof connectionState>

export const reportKind = z.enum(['storage', 'audit', 'outdated', 'unused', 'reactDoctor', 'lighthouse'])
export type ReportKind = z.infer<typeof reportKind>

export const helperInfo = z.object({
  helperInstanceId: text,
  appVersion: text,
  capabilities: z.array(text),
  supportedChecks: z.array(reportKind),
  contentDisclosure: z.boolean(),
  resolvePath: z.boolean(),
  /** MCP tools this client may call, without the `local_repos_` prefix. Registration reflects every grant. */
  tools: z.array(text).max(64),
})
export type HelperInfo = z.infer<typeof helperInfo>

export const reportRow = z.object({
  kind: reportKind,
  availability: z.enum(['available', 'missing', 'invalidated', 'unsupported']),
  freshness: z.enum(['snapshot', 'changed', 'unknown']),
  completeness: z.enum(['complete', 'partial', 'unknown']),
  measuredAt: text.optional(),
  lastAttempt: z.object({ status: z.enum(['running', 'succeeded', 'failed', 'cancelled']), at: text }).optional(),
  invalidationReason: text.optional(),
  /** One short headline such as "2 critical, 1 high" or "Score 87"; absent when not read. */
  headline: text.optional(),
  tone: z.enum(['good', 'warning', 'danger', 'neutral']),
})
export type ReportRow = z.infer<typeof reportRow>

export const projectView = z.object({
  id: z.string().regex(/^[a-f0-9]{20}$/),
  name: text,
  description: text,
  stack: z.array(text).max(30),
  packageManager: text.optional(),
  relativePath: text,
  /** How the bb path matched: exactly, inside the project, or through the main checkout of a bb worktree. */
  match: z.enum(['exact', 'inside', 'main-checkout']),
  worktreeRole: z.enum(['main', 'linked']).optional(),
  version: text.optional(),
  origin: text.optional(),
  author: text.optional(),
  license: text.optional(),
  homepage: text.optional(),
  aiInstructionFiles: z.array(text).max(20).optional(),
  /** Other projects in the same package workspace or visual group. */
  relatedCount: z.number().int().nonnegative().optional(),
  worktrees: z.array(z.object({ projectId: text, role: z.enum(['main', 'linked']), branch: text.optional(), dirty: z.boolean().optional(), path: text.optional() })).max(50).optional(),
  scannedAt: text,
  git: z.object({
    branch: text.optional(),
    dirty: z.boolean().optional(),
    unpushedCommits: z.number().int().nonnegative().optional(),
    hasOrigin: z.boolean().optional(),
    originRefsKnown: z.boolean().optional(),
    recentCommits: z.array(z.object({ hash: text, message: text, author: text, committedAt: text })).max(5),
  }).optional(),
  dev: z.object({ status: z.enum(['stopped', 'starting', 'running', 'error']), url: text.optional(), error: text.optional(), owned: z.boolean().optional(), processGeneration: text.optional() }).optional(),
  preview: z.object({ capturedAt: text, source: text }).optional(),
  remoteActivity: z.object({ available: z.boolean(), repository: text.optional(), scannedAt: text.optional(), issues: z.number().int().nonnegative(), pullRequests: z.number().int().nonnegative(), lastAttempt: z.object({ status: text, at: text }).optional() }).optional(),
  reports: z.array(reportRow),
  findings: z.object({
    total: z.number().int().nonnegative(),
    items: z.array(z.object({ id: text, kind: z.enum(['security', 'outdated', 'reactDoctor']), title: text, description: text, priority: z.enum(['critical', 'high']) })).max(5),
  }).optional(),
  scripts: z.object({
    total: z.number().int().nonnegative(),
    items: z.array(z.object({ name: text, command: text, category: text, commandTruncated: z.boolean() })).max(25),
  }).optional(),
})
export type ProjectView = z.infer<typeof projectView>

export const viewResult = z.object({
  state: connectionState,
  message: text.optional(),
  helper: helperInfo.optional(),
  project: projectView.optional(),
  readAt: text,
})
export type ViewResult = z.infer<typeof viewResult>

export const detectResult = z.object({ state: z.enum(['helper-offline', 'not-local-repos', 'online']), platform: text.optional() })
export type DetectResult = z.infer<typeof detectResult>

const connectionOptions = {
  helperUrl: z.string().url().max(512),
  credentialFile: z.string().min(1).max(4096),
}

/** Local Repos MCP tools the panel may call. The host worker refuses anything else. */
export const allowedTools = [
  'get_project', 'get_report', 'list_dependencies', 'read_readme', 'get_git_history', 'get_dev_status', 'read_dev_logs', 'get_remote_activity',
  'get_code_metrics', 'list_documents', 'read_document',
  'run_check', 'check_remote_activity', 'capture_preview', 'start_dev_server', 'stop_dev_server',
  'get_operation', 'get_operation_result', 'cancel_operation',
  'prepare_package_update', 'prepare_vulnerability_fix', 'prepare_dependency_cleanup',
  'apply_package_update', 'apply_vulnerability_fix', 'delete_node_modules',
] as const
export const allowedTool = z.enum(allowedTools)

const json = z.unknown()
export const toolOutcome = z.union([
  z.object({ ok: z.literal(true), data: json }),
  z.object({ ok: z.literal(false), code: text, message: text }),
])
export type ToolOutcome = z.infer<typeof toolOutcome>

const projectId = z.string().regex(/^[a-f0-9]{20}$/)
const maintenanceKind = z.enum(['package-update', 'vulnerability-fix', 'dependency-cleanup'])
export type MaintenanceKind = z.infer<typeof maintenanceKind>
export const auditFindingInput = z.object({ name: z.string().min(1).max(214), title: z.string().min(1).max(8000), range: z.string().max(2000).optional(), url: z.string().max(2000).optional() }).strict()

/** Effects the panel can start. Each becomes one Local Repos MCP operation. */
export const panelAction = z.union([
  z.object({ type: z.literal('check'), check: z.union([reportKind, z.literal('remoteActivity')]) }).strict(),
  z.object({ type: z.literal('preview'), source: z.enum(['auto', 'local', 'website']) }).strict(),
  z.object({ type: z.literal('dev-start') }).strict(),
  z.object({ type: z.literal('dev-stop'), processGeneration: z.string().regex(/^proc_[a-f0-9-]{36}$/) }).strict(),
  z.object({ type: z.literal('prepare'), kind: z.literal('package-update'), level: z.enum(['minor', 'patch']) }).strict(),
  z.object({ type: z.literal('prepare'), kind: z.literal('vulnerability-fix'), finding: auditFindingInput }).strict(),
  z.object({ type: z.literal('prepare'), kind: z.literal('dependency-cleanup') }).strict(),
  z.object({ type: z.literal('apply'), kind: maintenanceKind, planId: z.string().regex(/^plan_[a-f0-9-]{36}$/) }).strict(),
])
export type PanelAction = z.infer<typeof panelAction>

/** Bounded reads the panel loads on demand. */
export const panelRead = z.discriminatedUnion('type', [
  z.object({ type: z.literal('report'), kind: reportKind, cursor: z.string().max(4096).optional() }).strict(),
  z.object({ type: z.literal('dependencies'), cursor: z.string().max(4096).optional() }).strict(),
  z.object({ type: z.literal('readme'), cursor: z.string().max(4096).optional() }).strict(),
  z.object({ type: z.literal('history'), section: z.enum(['commits', 'branches', 'authors', 'activity']), cursor: z.string().max(4096).optional() }).strict(),
  z.object({ type: z.literal('code-metrics') }).strict(),
  z.object({ type: z.literal('documents') }).strict(),
  z.object({ type: z.literal('document'), path: z.string().min(1).max(1024), cursor: z.string().max(4096).optional() }).strict(),
  z.object({ type: z.literal('dev-logs'), cursor: z.string().max(4096).optional() }).strict(),
])
export type PanelRead = z.infer<typeof panelRead>

export const operationView = z.object({
  operationId: text,
  kind: text,
  state: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
  finishedAt: text.optional(),
  cancelRequested: z.boolean(),
  progress: z.object({ phase: text, detail: text.optional(), completed: z.number().optional(), total: z.number().optional() }).optional(),
  error: z.object({ code: text, message: text }).optional(),
  resultAvailable: z.boolean(),
})
export type OperationView = z.infer<typeof operationView>

const connection = { environmentId: z.string().min(1).max(256), projectId }

/** Methods the bb server calls on the plugin's host worker. */
export const hostContract = defineRpcContract({
  detect: {
    input: z.object({ helperUrl: connectionOptions.helperUrl }).strict(),
    output: detectResult,
    experimental_retryable: true,
  },
  projectView: {
    input: z.object({ ...connectionOptions, path: z.string().min(1).max(4096) }).strict(),
    output: viewResult,
    experimental_retryable: true,
  },
  connection: {
    input: z.object(connectionOptions).strict(),
    output: viewResult.omit({ project: true }),
    experimental_retryable: true,
  },
  tool: {
    input: z.object({ ...connectionOptions, name: allowedTool, args: z.record(z.string(), json) }).strict(),
    output: toolOutcome,
  },
  preview: {
    input: z.object({ ...connectionOptions, projectId }).strict(),
    output: z.object({ mimeType: text.optional(), data: z.string().max(3 * 1024 * 1024).optional() }),
    experimental_retryable: true,
  },
})

export const hostStatus = z.object({
  hostId: text,
  name: text,
  online: z.boolean(),
  result: viewResult.omit({ project: true }).optional(),
})

/** Methods the bb frontend calls on the plugin's server entry. */
export const rpcContract = defineRpcContract({
  detect: {
    input: z.object({ environmentId: z.string().min(1).max(256) }).strict(),
    output: z.object({ visible: z.boolean(), state: z.union([detectResult.shape.state, z.literal('no-workspace'), z.literal('host-unavailable')]) }),
    tags: ({ environmentId }) => [`environment:${environmentId}`],
  },
  projectView: {
    input: z.object({ environmentId: z.string().min(1).max(256) }).strict(),
    output: z.object({ result: viewResult.optional(), workspace: z.enum(['ready', 'no-workspace', 'host-unavailable']), uiUrl: text }),
    tags: ({ environmentId }) => [`environment:${environmentId}`],
  },
  connectionCheck: {
    input: z.null(),
    output: z.object({ hosts: z.array(hostStatus).max(64) }),
  },
  act: {
    input: z.object({ ...connection, action: panelAction }).strict(),
    output: toolOutcome,
  },
  operation: {
    input: z.object({ environmentId: connection.environmentId, operationId: z.string().regex(/^op_[a-f0-9-]{36}$/), cancel: z.boolean().optional() }).strict(),
    output: z.union([z.object({ ok: z.literal(true), operation: json, rows: json.optional() }), z.object({ ok: z.literal(false), code: text, message: text })]),
  },
  read: {
    input: z.object({ ...connection, read: panelRead }).strict(),
    output: toolOutcome,
    tags: ({ environmentId }) => [`environment:${environmentId}`],
  },
  preview: {
    input: z.object(connection).strict(),
    output: z.object({ mimeType: text.optional(), data: z.string().max(3 * 1024 * 1024).optional() }),
    tags: ({ environmentId }) => [`environment:${environmentId}`],
  },
})
