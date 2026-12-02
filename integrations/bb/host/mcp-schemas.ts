// Plugin-local copies of the Local Repos MCP output fields this plugin reads.
// Objects are non-strict so newer helpers can add fields. mcp-schemas.test.ts
// parses real helper output against these copies to catch drift.
import { z } from 'zod'
import { reportKind } from '../contract.js'

const text = z.string()
const page = <T extends z.ZodType>(row: T) => z.object({ items: z.array(row), total: z.number().int().nonnegative() })

export const serverInfo = z.object({
  appVersion: text,
  helperInstanceId: text,
  capabilities: z.array(text),
  supportedChecks: z.array(text),
  contentDisclosure: z.boolean(),
})

export const resolvedPath = z.discriminatedUnion('status', [
  z.object({ status: z.literal('matched'), projectId: text, rootId: text, relativePath: text, exact: z.boolean() }),
  z.object({ status: z.enum(['not-scanned', 'not-found']), rootId: text }),
])

export const reportSummary = z.object({
  kind: reportKind,
  availability: z.enum(['available', 'missing', 'invalidated', 'unsupported']),
  measuredAt: text.optional(),
  freshness: z.enum(['snapshot', 'changed', 'unknown']),
  completeness: z.enum(['complete', 'partial', 'unknown']),
  lastAttempt: z.object({ status: z.enum(['running', 'succeeded', 'failed', 'cancelled']), at: text }).optional(),
  invalidation: z.object({ at: text, reason: text }).optional(),
})

export const projectDetail = z.object({
  id: text,
  name: text,
  description: text,
  stack: z.array(text),
  packageManager: text.optional(),
  rootMemberships: z.array(z.object({ rootId: text, relativePath: text })),
  git: z.object({ branch: text.optional(), dirty: z.boolean().optional() }).optional(),
  gitContext: z.object({ role: z.enum(['main', 'linked']) }).optional(),
  devStatus: z.enum(['stopped', 'starting', 'running', 'error']),
  reports: z.array(reportSummary),
  scannedAt: text,
  version: text.optional(),
  origin: text.optional(),
  preview: z.object({ capturedAt: text, source: text }).optional(),
  author: text.optional(),
  license: text.optional(),
  homepage: text.optional(),
  aiInstructionFiles: z.array(text).optional(),
  relatedProjectIds: z.array(text).optional(),
  repository: z.object({ worktrees: z.array(z.object({ projectId: text, role: z.enum(['main', 'linked']), path: text.optional(), branch: text.optional(), dirty: z.boolean().optional() })) }).optional(),
})

export const pushStatus = z.object({ available: z.boolean(), hasOrigin: z.boolean(), originRefsKnown: z.boolean(), unpushedCommits: z.number(), dirty: z.boolean() })
export const history = z.object({ available: z.boolean(), rows: page(z.object({ hash: text, author: text, committedAt: text, message: text })) })
export const devStatus = z.object({ status: z.enum(['stopped', 'starting', 'running', 'error']), url: text.optional(), error: text.optional(), owned: z.boolean().optional(), processGeneration: text.optional() })
export const remoteActivity = z.object({ available: z.boolean(), repository: text.optional(), scannedAt: text.optional(), issues: z.number(), pullRequests: z.number(), lastAttempt: z.object({ status: text, at: text }).optional() })
export const findings = z.object({ rows: page(z.object({ id: text, kind: z.enum(['security', 'outdated', 'reactDoctor']), title: text, description: text, priority: z.enum(['critical', 'high']) })) })
export const scripts = page(z.object({ name: text, command: text, category: text, commandTruncated: z.boolean() }))

const counts = z.object({ info: z.number(), low: z.number(), moderate: z.number(), high: z.number(), critical: z.number() })
export const reportView = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('storage'), report: z.object({ totalBytes: z.number(), nodeModulesBytes: z.number(), hasNodeModules: z.boolean() }).optional() }),
  z.object({ kind: z.literal('audit'), report: z.object({ counts }).optional() }),
  z.object({ kind: z.literal('outdated'), report: z.object({ score: z.number(), level: z.enum(['current', 'low', 'moderate', 'high']) }).optional(), rows: z.object({ total: z.number() }) }),
  z.object({ kind: z.literal('unused'), report: z.object({}).optional(), rows: z.object({ total: z.number() }) }),
  z.object({ kind: z.literal('reactDoctor'), report: z.object({ score: z.number().nullable(), label: text }).optional() }),
  z.object({ kind: z.literal('lighthouse'), report: z.object({ formFactor: text, categories: z.array(z.object({ id: text, title: text, score: z.number().nullable() })) }).optional() }),
])
