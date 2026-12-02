// Shared contracts for the bb frontend, the bb server entry, and the host worker.
// Keep this module free of Node and browser APIs: all three entries import it.
import { defineRpcContract } from '@get-bb/plugin-sdk'
import { z } from 'zod'

export const DEFAULT_HELPER_URL = 'http://127.0.0.1:4318'
export const DEFAULT_UI_URL = 'http://127.0.0.1:5180'
export const DEFAULT_CREDENTIAL_FILE = '~/.config/local-repos/mcp-client.json'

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
  scannedAt: text,
  git: z.object({
    branch: text.optional(),
    dirty: z.boolean().optional(),
    unpushedCommits: z.number().int().nonnegative().optional(),
    hasOrigin: z.boolean().optional(),
    originRefsKnown: z.boolean().optional(),
    recentCommits: z.array(z.object({ hash: text, message: text, author: text, committedAt: text })).max(5),
  }).optional(),
  dev: z.object({ status: z.enum(['stopped', 'starting', 'running', 'error']), url: text.optional(), error: text.optional() }).optional(),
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
})
