// Shapes the panel reads from Local Repos MCP responses. Non-strict so newer
// helpers can add fields; anything that does not parse is shown as unavailable.
import { z } from 'zod'
import { operationView } from '../contract.js'

const text = z.string()
const page = <T extends z.ZodType>(row: T) => z.object({ items: z.array(row), nextCursor: z.string().nullable(), total: z.number() })

export const packageTarget = z.object({ name: text, from: text, to: text, kind: text.optional() })
export const maintenancePlan = z.object({
  planId: text,
  kind: z.enum(['package-update', 'vulnerability-fix', 'dependency-cleanup']),
  projectId: text,
  affectedProjectIds: z.array(text),
  expiresAt: text,
  level: z.enum(['minor', 'patch']).optional(),
  targets: z.array(packageTarget),
  skipped: z.array(z.object({ name: text, reason: text })),
  cleanup: z.object({ allocatedBytes: z.number(), partial: z.boolean() }).optional(),
  files: z.array(z.object({ projectId: text, name: text })),
  preconditions: text,
  impact: text,
})
export type MaintenancePlan = z.infer<typeof maintenancePlan>

export const maintenanceResult = z.object({
  kind: z.literal('maintenance'),
  status: z.enum(['succeeded', 'failed']),
  attempted: z.array(packageTarget),
  completed: z.array(packageTarget),
  cleanupAttempted: z.boolean(),
  unknowns: z.array(text),
})

export const operationRows = z.object({ items: z.array(z.unknown()) })
export const operationResponse = z.object({ operation: operationView, rows: operationRows.nullable().optional() })

export const auditRow = z.object({ name: text, severity: z.enum(['info', 'low', 'moderate', 'high', 'critical']), range: text.optional(), title: text, url: text.optional(), fixAvailable: z.boolean().optional(), fixTarget: z.object({ name: text, version: text, isSemVerMajor: z.boolean().optional() }).optional(), direct: z.boolean().optional() })
export const outdatedRow = z.discriminatedUnion('rowKind', [
  z.object({ rowKind: z.literal('finding'), name: text, current: text, wanted: text.optional(), latest: text, change: z.enum(['major', 'minor', 'patch', 'prerelease']) }),
  z.object({ rowKind: z.literal('skipped'), name: text, reason: text }),
])
export const unusedRow = z.object({ name: text, version: text, kind: text, line: z.number().optional() })
export const doctorRow = z.object({ filePath: text, line: z.number(), rule: text, severity: z.enum(['error', 'warning']), message: text, help: text, url: text.optional() })
export const lighthouseRow = z.object({ id: text, title: text, score: z.number().nullable(), displayValue: text.optional() })

export const reportDetail = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('storage'), availability: text, report: z.object({ totalBytes: z.number(), nodeModulesBytes: z.number(), hasNodeModules: z.boolean(), partial: z.boolean() }).optional() }),
  z.object({ kind: z.literal('audit'), availability: text, rows: page(auditRow) }),
  z.object({ kind: z.literal('outdated'), availability: text, rows: page(outdatedRow) }),
  z.object({ kind: z.literal('unused'), availability: text, rows: page(unusedRow) }),
  z.object({ kind: z.literal('reactDoctor'), availability: text, rows: page(doctorRow) }),
  z.object({ kind: z.literal('lighthouse'), availability: text, report: z.object({ url: text, formFactor: text, categories: z.array(z.object({ id: text, title: text, score: z.number().nullable() })) }).optional(), rows: page(lighthouseRow) }),
])
export type ReportDetail = z.infer<typeof reportDetail>

export const branchHistory = z.object({ rows: page(z.object({ ref: text, name: text, remote: z.boolean() })) })
export const dependencies = page(z.object({ name: text, version: text, kind: text }))
export const readme = z.object({ text, nextCursor: z.string().nullable(), truncated: z.boolean(), available: z.boolean() })
export const devLogs = z.object({ text, truncated: z.boolean(), nextCursor: z.string().nullable(), snapshotAt: text })
