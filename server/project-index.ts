import { z } from 'zod'
import path from 'node:path'
import { realpath } from 'node:fs/promises'
import type { HelperReportKind, RepoProject } from '../src/types'
import { packageMatches } from '../src/lib/packages'
import { discoverProjectScripts } from '../src/lib/project-scripts'
import { projectTodos } from '../src/lib/project-todos'
import { configureOutdatedReport, OUTDATED_SCORE_EXPLANATION } from '../src/lib/outdated'
import { isReactProject } from '../src/lib/react-doctor'
import { isLighthouseProject } from '../src/lib/lighthouse'
import { defaultSettings } from '../src/lib/settings'
import type { HelperApplication } from './application'
import { isWithin, type RegisteredProject } from './scanner'
import { allowedRoot, type Principal, type AllowedRoot } from './mcp/policy'
import { McpFailure } from './mcp/errors'
import { clean, cleanText, Cursors, digest, utf8Chunk } from './mcp/output'
import * as s from './mcp/schemas'

export interface PageQuery { limit?: number; cursor?: string }
export const filtersSchema = z.strictObject({ stack: z.array(s.text).max(30).optional(), packageManager: z.array(s.manager).max(4).optional(), hasPackageJson: z.boolean().optional(), gitDirty: z.boolean().optional(), devStatus: z.array(z.enum(['stopped', 'starting', 'running', 'error'])).max(4).optional(), reportKind: s.reportKind.optional(), reportAvailability: z.array(s.availability).max(4).optional(), dependency: z.strictObject({ name: z.string().min(1).max(256), version: z.string().min(1).max(256).optional() }).optional() })
export interface ListQuery extends PageQuery { rootId?: string; query?: string; filters?: z.infer<typeof filtersSchema>; sort?: string }
interface ReportState { value?: unknown; invalidation?: { at: string; reason: string }; revision: number; lastAttempt?: z.infer<typeof s.reportSummary>['lastAttempt'] }
export class ProjectIndex {
  readonly cursors = new Cursors()
  invalidationCount = 0
  private readonly snapshots = new Map<string, string>()
  private readonly reports = new Map<string, ReportState>()
  constructor(readonly application: HelperApplication) {}
  roots(principal: Principal, rootId?: string) { return rootId ? [allowedRoot(principal, rootId)] : principal.roots }
  entries(principal: Principal, rootId?: string) {
    const ids = new Set<string>()
    for (const root of this.roots(principal, rootId)) {
      const snapshot = this.application.roots.get(root.id)
      if (rootId && !snapshot) throw new McpFailure('ROOT_NOT_SCANNED', 'Scan this root first.')
      for (const [id, membership] of snapshot?.members ?? []) if (membership.observed) ids.add(id)
    }
    return [...ids].map(id => this.application.registry.lookup(id))
  }
  entry(principal: Principal, projectId: string) {
    if (!this.entries(principal).some(entry => entry.project.id === projectId)) throw new McpFailure('PROJECT_NOT_FOUND', 'Project not found.')
    return this.application.registry.lookup(projectId)
  }
  processEntry(principal: Principal, projectId: string) {
    // Use recorded ownership, even after a directory moves or disappears from a scan.
    // This exception never grants filesystem access or permission to start new code.
    const entry = (() => { try { return this.application.registry.lookup(projectId) } catch { return undefined } })()
    if (!entry || !principal.roots.some(root => isWithin(root.directory, entry.directory))) throw new McpFailure('PROJECT_NOT_FOUND', 'Project not found.')
    return entry
  }
  async checkedEntry(principal: Principal, projectId: string, workspace = false): Promise<RegisteredProject> {
    this.entry(principal, projectId)
    const entry = await this.application.registry.get(projectId)
    const allowed = principal.roots.filter(root => isWithin(root.directory, entry.directory)).sort((a, b) => a.directory.length - b.directory.length)
    const selected = allowed.find(root => !workspace || isWithin(root.directory, entry.workspaceDirectory ?? entry.directory))
    if (!selected) throw new McpFailure('ROOT_NOT_ALLOWED', 'This operation needs permission for the effective workspace.')
    // Services must enforce the caller's root, not a broader registry registration.
    return { ...entry, root: selected.directory }
  }
  rootSummary(principal: Principal, root: AllowedRoot) {
    const snapshot = this.application.roots.get(root.id)
    const members = [...snapshot?.members.values() ?? []]
    return { rootId: root.id, name: root.name, ...(principal.disclosePaths ? { path: root.directory } : {}), scanned: !!snapshot, scannedAt: snapshot?.scannedAt, projectCount: members.filter(member => member.observed).length, notObservedCount: members.filter(member => !member.observed).length, warnings: clean(snapshot?.warnings ?? [], principal), completeness: !snapshot ? 'unknown' as const : snapshot.warnings.length ? 'partial' as const : 'complete' as const }
  }
  coverage(projects: RepoProject[], kinds: s.ReportKind[] = s.reportKind.options) {
    const values = projects.flatMap(project => kinds.map(kind => this.reportSummary(project, kind)))
    return { known: values.filter(value => value.availability === 'available').length, missing: values.filter(value => value.availability === 'missing').length, invalidated: values.filter(value => value.availability === 'invalidated').length, partial: values.filter(value => value.completeness === 'partial').length, unsupported: values.filter(value => value.availability === 'unsupported').length, failed: values.filter(value => value.lastAttempt?.status === 'failed').length, completeness: 'unknown' as const }
  }
  page<T>(principal: Principal, key: unknown, values: T[], query: PageQuery = {}, coverage = { known: values.length, missing: 0, invalidated: 0, partial: 0, completeness: 'complete' as 'complete' | 'partial' | 'unknown' }) {
    const sanitized = clean(values, principal)
    const binding = [principal.id, this.application.helperInstanceId, this.application.revision, key, digest(sanitized)]
    const start = this.cursors.offset(query.cursor, binding)
    if (start > values.length) throw new McpFailure('CURSOR_EXPIRED', 'Read the first page again.')
    const items: T[] = []
    let size = 0
    for (const row of sanitized.slice(start, start + (query.limit ?? 25))) {
      const bytes = Buffer.byteLength(JSON.stringify(row))
      if (size + bytes > 32 * 1024) {
        if (!items.length) throw new McpFailure('RESOURCE_LIMIT', 'A result row exceeds the output limit.')
        break
      }
      items.push(row); size += bytes
    }
    const next = start + items.length
    return { items, nextCursor: next < values.length ? this.cursors.encode(binding, next) : null, total: values.length, coverage }
  }
  reportState(project: RepoProject, kind: HelperReportKind) {
    const key = `${project.id}:${kind}`
    let state = this.reports.get(key)
    if (!state) { state = { value: project[kind], revision: this.application.revision }; this.reports.set(key, state) }
    if (state.value !== project[kind]) {
      if (state.value && !project[kind]) state.invalidation = { at: new Date().toISOString(), reason: 'The helper invalidated this report.' }
      if (project[kind]) state.invalidation = undefined
      state.value = project[kind]
      state.revision = ++this.application.revision
    }
    return state
  }
  attempt(project: RepoProject, kind: HelperReportKind, status: 'running' | 'succeeded' | 'failed', operationId: string) {
    this.reportState(project, kind).lastAttempt = { operationId, status, at: new Date().toISOString(), ...(status === 'failed' ? { errorCode: 'OPERATION_FAILED' } : {}) }
    this.application.revision++
  }
  invalidate(project: RepoProject, reason: string, revision = ++this.application.revision) {
    this.invalidationCount += s.reportKind.options.length
    for (const kind of s.reportKind.options) {
      const state = this.reportState(project, kind)
      state.invalidation = { at: new Date().toISOString(), reason }
      project[kind] = undefined
      state.value = undefined
      state.revision = revision
    }
  }
  reportSummary(project: RepoProject, kind: s.ReportKind): z.infer<typeof s.reportSummary> {
    const state = this.reportState(project, kind)
    const report = project[kind]
    const invalidated = !!state.invalidation
    const unsupported = kind === 'storage' ? false : !project.hasPackageJson || (kind === 'reactDoctor' && !isReactProject(project)) || (kind === 'lighthouse' && !isLighthouseProject(project))
    const partial = report && ('partial' in report ? report.partial : 'warning' in report ? !!report.warning : 'warnings' in report ? !!report.warnings?.length : false)
    return { kind, availability: invalidated ? 'invalidated' : report ? 'available' : unsupported ? 'unsupported' : 'missing', measuredAt: report && ('measuredAt' in report ? report.measuredAt : report.scannedAt), freshness: invalidated ? 'changed' : report ? 'snapshot' : 'unknown', completeness: report && !invalidated ? partial ? 'partial' : kind === 'storage' ? 'complete' : 'unknown' : 'unknown', reportRevision: state.revision, invalidation: state.invalidation, lastAttempt: state.lastAttempt }
  }
  summary(principal: Principal, entry: RegisteredProject, rootId?: string) {
    const p = entry.project
    const snapshot = digest([p.dev, p.dependencies, p.scripts, p.git, p.gitContext])
    const prior = this.snapshots.get(p.id)
    if (prior && prior !== snapshot) this.application.revision++
    this.snapshots.set(p.id, snapshot)
    const memberships = principal.roots.flatMap(root => {
      const member = this.application.roots.get(root.id)?.members.get(p.id)
      return member?.observed ? [{ rootId: root.id, relativePath: member.relativePath }] : []
    })
    const visible = new Set(this.entries(principal).map(entry => entry.project.id))
    const workspace = this.entries(principal).find(other => other.directory === (entry.workspaceDirectory ?? entry.directory))
    const truncatedFields: string[] = []
    const bounded = (field: string, value: string, bytes: number) => {
      if (Buffer.byteLength(value) > bytes) truncatedFields.push(field)
      return utf8Chunk(value, 0, bytes).text
    }
    const name = bounded('name', p.name, 512)
    const description = bounded('description', p.description, 2048)
    const stack = p.stack.slice(0, 64).map(value => bounded('stack', value, 128))
    if (p.stack.length > stack.length) truncatedFields.push('stack')
    const context = p.gitContext
    const gitContext = context?.state === 'verified' && entry.gitIdentity && principal.roots.some(root => isWithin(root.directory, entry.gitIdentity!.checkoutDirectory)) ? { state: context.state, repositoryId: context.repositoryId, worktreeId: context.worktreeId, role: context.role } : undefined
    return { id: p.id, name, description, stack, truncatedFields: [...new Set(truncatedFields)], packageManager: p.packageManager, hasPackageJson: !!p.hasPackageJson, rootMemberships: memberships, selectedMembership: rootId ? memberships.find(value => value.rootId === rootId) : undefined, visualGroupId: p.monorepo && visible.has(p.monorepo.id) ? p.monorepo.id : undefined, packageWorkspaceId: workspace?.project.id, git: p.git && (!entry.gitDirectory || principal.roots.some(root => isWithin(root.directory, entry.gitDirectory!))) ? { branch: p.git.branch, dirty: p.git.dirty } : undefined, gitContext, devStatus: p.dev?.status ?? 'stopped', reports: s.reportKind.options.map(kind => this.reportSummary(p, kind)), scannedAt: p.scannedAt }
  }
  repository(principal: Principal, entry: RegisteredProject) {
    const context = entry.project.gitContext
    if (context?.state !== 'verified') return undefined
    const rows = new Map<string, { id: string; projectId: string; role: 'main' | 'linked'; path?: string; branch?: string; head?: string; dirty?: boolean }>()
    for (const member of this.entries(principal)) {
      const memberContext = member.project.gitContext
      if (memberContext?.state !== 'verified' || memberContext.repositoryId !== context.repositoryId || !member.gitIdentity) continue
      const grant = principal.roots.find(root => isWithin(root.directory, member.gitIdentity!.checkoutDirectory))
      if (!grant || rows.has(memberContext.worktreeId)) continue
      // Build from authorized memberships, never redact an unrestricted worktree list.
      rows.set(memberContext.worktreeId, { id: memberContext.worktreeId, projectId: member.project.id, role: memberContext.role, ...(principal.disclosePaths ? { path: path.relative(grant.directory, member.gitIdentity.checkoutDirectory) || '.' } : {}), branch: member.project.git?.branch, head: member.project.git?.commit, dirty: member.project.git?.dirty })
    }
    if (!rows.size) return undefined
    return { id: context.repositoryId, scope: 'authorized-checkouts' as const, sharedRefs: true as const, worktrees: [...rows.values()] }
  }
  list(principal: Principal, query: ListQuery) {
    const f = query.filters
    const stacks = f?.stack && new Set(f.stack)
    const managers = f?.packageManager && new Set(f.packageManager)
    const devStatuses = f?.devStatus && new Set(f.devStatus)
    const availability = f?.reportAvailability && new Set(f.reportAvailability)
    let entries = this.entries(principal, query.rootId).filter(({ project: p }) => {
      if (stacks && !p.stack.some(stack => stacks.has(stack))) return false
      if (managers && !managers.has(p.packageManager)) return false
      if (f?.hasPackageJson !== undefined && !!p.hasPackageJson !== f.hasPackageJson) return false
      if (f?.gitDirty !== undefined && p.git?.dirty !== f.gitDirty) return false
      if (devStatuses && !devStatuses.has(p.dev?.status ?? 'stopped')) return false
      if (f?.dependency && !packageMatches(p, `${f.dependency.name}${f.dependency.version ? `@${f.dependency.version}` : ''}`).length) return false
      if (availability && !(f?.reportKind ? [f.reportKind] : s.reportKind.options).some(kind => availability.has(this.reportSummary(p, kind).availability))) return false
      if (f?.reportKind && !f.reportAvailability && this.reportSummary(p, f.reportKind).availability !== 'available') return false
      const q = query.query?.toLowerCase().trim()
      return !q || [p.name, p.dirName, p.description, ...p.stack, p.git?.branch, p.git?.origin, p.author, p.license, p.homepage, p.packageManager, ...p.aiInstructionFiles ?? [], ...this.summary(principal, { ...this.application.registry.lookup(p.id), project: p }, query.rootId).rootMemberships.map(member => member.relativePath), ...(p.dependencies ?? []).map(d => `${d.name}@${d.version}`)].some(value => value?.toLowerCase().includes(q))
    })
    const sort = query.sort ?? 'name'
    const field = sort.replace(/^-/, '')
    const value = (entry: RegisteredProject) => field === 'scannedAt' ? entry.project.scannedAt : field === 'path' ? this.summary(principal, entry, query.rootId).rootMemberships.filter(m => !query.rootId || m.rootId === query.rootId).map(m => `${m.rootId}/${m.relativePath}`).sort()[0] ?? '' : entry.project.name
    entries = entries.sort((a, b) => (sort.startsWith('-') ? -1 : 1) * value(a).localeCompare(value(b)) || a.project.id.localeCompare(b.project.id))
    const { cursor: _cursor, limit: _limit, ...key } = query
    const summaries = entries.map(entry => {
      const summary = this.summary(principal, entry, query.rootId)
      const q = query.query?.toLowerCase().trim()
      const dependencyQuery = f?.dependency ? `${f.dependency.name}${f.dependency.version ? `@${f.dependency.version}` : ''}` : q
      const dependencies = dependencyQuery ? packageMatches(entry.project, dependencyQuery) : []
      const fields = q ? Object.entries({ name: entry.project.name, description: entry.project.description, stack: entry.project.stack.join(' '), path: summary.rootMemberships.map(member => member.relativePath).join(' '), branch: entry.project.git?.branch, origin: entry.project.git?.origin, author: entry.project.author, license: entry.project.license, homepage: entry.project.homepage, packageManager: entry.project.packageManager, aiInstructionFiles: entry.project.aiInstructionFiles?.join(' ') }).filter(([, value]) => value?.toLowerCase().includes(q)).map(([key]) => key) : []
      return { ...summary, ...(q || f?.dependency ? { matches: { fields, dependencies: dependencies.slice(0, 5), omittedDependencies: Math.max(0, dependencies.length - 5) } } : {}) }
    })
    return this.page(principal, ['projects', key], summaries, query, this.coverage(entries.map(entry => entry.project)))
  }
  dependencies(principal: Principal, projectId: string, query: PageQuery & { name?: string; kind?: string }) {
    const p = this.entry(principal, projectId).project
    const values = (p.dependencies ?? []).filter(d => (!query.name || d.name.toLowerCase().includes(query.name.toLowerCase())) && (!query.kind || d.kind === query.kind)).sort((a, b) => a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind))
    return this.page(principal, ['dependencies', projectId, query.name, query.kind], values, query)
  }
  scripts(principal: Principal, projectId: string, query: PageQuery & { category?: string }) {
    const p = this.entry(principal, projectId).project
    const values = discoverProjectScripts(p).filter(row => !query.category || row.category === query.category).map(row => ({ ...row, command: utf8Chunk(row.command, 0, 4096).text, commandTruncated: Buffer.byteLength(row.command) > 4096, launchEnabled: false as const, manifestRevision: digest(p.scripts) }))
    return this.page(principal, ['scripts', projectId, query.category], values, query)
  }
  detail(principal: Principal, projectId: string, include: string[] = []) {
    const entry = this.entry(principal, projectId), p = entry.project
    const visible = new Set(this.entries(principal).map(entry => entry.project.id))
    return clean({ ...this.summary(principal, entry), repository: this.repository(principal, entry), version: p.version, author: p.author, license: p.license, homepage: p.homepage, origin: !entry.gitDirectory || principal.roots.some(root => isWithin(root.directory, entry.gitDirectory!)) ? p.git?.origin : undefined, aiInstructionFiles: p.aiInstructionFiles ?? [], relatedProjectIds: this.application.registry.related(projectId).map(entry => entry.project.id).filter(id => visible.has(id)), capabilities: { analysis: principal.capabilities.includes('analysis'), development: principal.capabilities.includes('development'), mutation: principal.capabilities.includes('maintenance') && !!principal.maintenanceAutomation?.length, disabledReason: 'Checks require analysis and their network/project-execution capabilities. Development starts require development, network, and project-execution. Maintenance requires maintenance permission; applies additionally require local scoped automation grants.' }, resources: [`local-repos://v1/projects/${projectId}`, ...(principal.discloseContent ? [`local-repos://v1/projects/${projectId}/readme`] : []), ...s.reportKind.options.map(kind => `local-repos://v1/projects/${projectId}/reports/${kind}`), ...(p.preview && principal.discloseContent ? [`local-repos://v1/projects/${projectId}/preview`] : [])], ...(include.includes('dependencies') ? { dependencies: this.dependencies(principal, projectId, {}) } : {}), ...(include.includes('scripts') ? { scripts: this.scripts(principal, projectId, {}) } : {}), preview: p.preview ? { capturedAt: p.preview.capturedAt, source: p.preview.source, kind: p.preview.kind, url: p.preview.url } : undefined }, principal)
  }
  /** Resolve a caller-supplied path to the deepest observed project containing it, within the caller's roots. */
  async resolvePath(principal: Principal, input: string): Promise<z.infer<typeof s.resolvedPath>> {
    if (!path.isAbsolute(input)) throw new McpFailure('INVALID_ARGUMENT', 'Use an absolute path.')
    // Missing and unauthorized paths share one error so the tool is not a filesystem existence oracle.
    const outside = () => new McpFailure('PATH_OUTSIDE_ROOTS', 'This path is not inside a folder shared with this client.')
    const canonical = await realpath(input).catch(() => { throw outside() })
    const roots = principal.roots.filter(root => isWithin(root.directory, canonical)).sort((a, b) => b.directory.length - a.directory.length)
    if (!roots.length) throw outside()
    let best: { projectId: string; rootId: string; relativePath: string; directory: string } | undefined
    for (const root of roots) {
      for (const [projectId, member] of this.application.roots.get(root.id)?.members ?? []) {
        if (!member.observed) continue
        const { directory } = this.application.registry.lookup(projectId)
        if (isWithin(directory, canonical) && (!best || directory.length > best.directory.length)) best = { projectId, rootId: root.id, relativePath: member.relativePath, directory }
      }
    }
    if (best) return { status: 'matched', projectId: best.projectId, rootId: best.rootId, relativePath: best.relativePath, exact: best.directory === canonical }
    const unscanned = roots.find(root => !this.application.roots.has(root.id))
    return { status: unscanned ? 'not-scanned' : 'not-found', rootId: (unscanned ?? roots[0]).id }
  }
  readme(principal: Principal, projectId: string, query: { cursor?: string; maxBytes?: number }) {
    if (!principal.discloseContent) throw new McpFailure('CAPABILITY_DISABLED', 'README content disclosure is disabled.')
    const p = this.entry(principal, projectId).project
    const text = cleanText(p.readme ?? '', principal)
    const contentRevision = digest(text)
    const binding = [principal.id, this.application.helperInstanceId, projectId, 'readme', contentRevision]
    const offset = this.cursors.offset(query.cursor, binding)
    let chunk = utf8Chunk(text, offset, query.maxBytes ?? 32 * 1024)
    // Structured output and its escaped text fallback both count on the wire.
    while (Buffer.byteLength(JSON.stringify({ data: chunk.text, content: JSON.stringify(chunk.text) })) > 110 * 1024) chunk = utf8Chunk(text, offset, Math.max(4, Math.floor(Buffer.byteLength(chunk.text) / 2)))
    return { text: chunk.text, contentRevision, nextCursor: chunk.end < chunk.total ? this.cursors.encode(binding, chunk.end) : null, truncated: chunk.end < chunk.total, sourceTimestamp: p.scannedAt, available: p.readme !== undefined }
  }
  codeMetrics(principal: Principal, projectId: string): z.infer<typeof s.codeMetrics> {
    const metrics = this.entry(principal, projectId).project.codeMetrics
    if (!metrics) return { available: false, totalLines: 0, totalFiles: 0, partial: false, warnings: [], languages: [], largestFiles: [] }
    return clean({
      available: true, scannedAt: metrics.scannedAt, totalLines: metrics.totalLines, totalFiles: metrics.totalFiles, partial: metrics.partial, warnings: metrics.warnings.slice(0, 20),
      ...(metrics.fileStatistics ? { fileStatistics: metrics.fileStatistics } : {}),
      languages: [...metrics.languages].sort((a, b) => b.lines - a.lines).slice(0, 50).map(language => ({ name: language.name, lines: language.lines, files: language.files, ...(language.fileStatistics ? { fileStatistics: language.fileStatistics } : {}) })),
      largestFiles: (metrics.largestFiles ?? []).slice(0, 10),
    }, principal)
  }
  documents(principal: Principal, projectId: string): z.infer<typeof s.documents> {
    const documentation = this.entry(principal, projectId).project.documentation
    return clean({
      files: (documentation?.files ?? []).slice(0, 200).map(file => ({ path: file.path, available: file.content !== undefined, ...(file.content !== undefined ? { bytes: Buffer.byteLength(file.content) } : { unavailable: file.unavailable ?? 'Unavailable.' }) })),
      warnings: (documentation?.warnings ?? []).slice(0, 20),
    }, principal)
  }
  /** A UTF-8 chunk of one cached document. Never reads the filesystem. */
  document(principal: Principal, projectId: string, query: { path: string; cursor?: string; maxBytes?: number }): z.infer<typeof s.documentChunk> {
    if (!principal.discloseContent) throw new McpFailure('CAPABILITY_DISABLED', 'Document content disclosure is disabled.')
    const file = this.entry(principal, projectId).project.documentation?.files.find(candidate => candidate.path === query.path)
    if (!file) throw new McpFailure('DOCUMENT_NOT_FOUND', 'No scanned document has this path.')
    if (file.content === undefined) throw new McpFailure('DOCUMENT_UNAVAILABLE', file.unavailable ?? 'This document could not be read during the scan.')
    const text = cleanText(file.content, principal)
    const contentRevision = digest(text)
    const binding = [principal.id, this.application.helperInstanceId, projectId, 'document', query.path, contentRevision]
    const offset = this.cursors.offset(query.cursor, binding)
    let chunk = utf8Chunk(text, offset, query.maxBytes ?? 32 * 1024)
    while (Buffer.byteLength(JSON.stringify({ data: chunk.text, content: JSON.stringify(chunk.text) })) > 110 * 1024) chunk = utf8Chunk(text, offset, Math.max(4, Math.floor(Buffer.byteLength(chunk.text) / 2)))
    return { path: query.path, text: chunk.text, contentRevision, nextCursor: chunk.end < chunk.total ? this.cursors.encode(binding, chunk.end) : null, truncated: chunk.end < chunk.total }
  }
  remoteActivity(principal: Principal, projectId: string): z.infer<typeof s.remoteActivity> {
    const project = this.entry(principal, projectId).project
    const report = project.remoteActivity
    const attempt = this.reportState(project, 'remoteActivity').lastAttempt
    return clean({ available: !!report, ...(report ? { repository: report.repository, scannedAt: report.scannedAt } : {}), issues: report?.issues.length ?? 0, pullRequests: report?.pullRequests.length ?? 0, ...(attempt ? { lastAttempt: { status: attempt.status, at: attempt.at } } : {}) }, principal)
  }
  report(principal: Principal, projectId: string, kind: s.ReportKind, query: PageQuery) {
    const entry = this.entry(principal, projectId)
    if (kind !== 'storage' && !principal.roots.some(root => isWithin(root.directory, entry.workspaceDirectory ?? entry.directory))) throw new McpFailure('ROOT_NOT_ALLOWED', 'This report requires permission for the package workspace.')
    const p = entry.project
    const summary = this.reportSummary(p, kind)
    const report = summary.availability === 'available' ? p[kind] : undefined
    if (kind === 'storage') {
      if (query.cursor || query.limit !== undefined) throw new McpFailure('INVALID_ARGUMENT', 'Storage is scalar and does not accept pagination.')
      return clean({ ...summary, report }, principal)
    }
    const data = report ? { ...report } as Record<string, unknown> : undefined
    let rows: unknown[] = []
    if (data) {
      rows = (data.findings ?? data.audits ?? []) as unknown[]
      if (kind === 'outdated') rows = [...rows.map(row => ({ ...row as object, rowKind: 'finding' })), ...(data.skipped as object[] ?? []).map(row => ({ ...row, rowKind: 'skipped' }))]
      delete data.findings; delete data.audits; delete data.skipped
    }
    return clean({ ...summary, report: data, rows: this.page(principal, ['report', projectId, kind], rows, query, this.coverage([p], [kind])) }, principal)
  }
  findings(principal: Principal, query: PageQuery & { rootId?: string; projectId?: string; kinds?: string[]; minimumSeverity?: string }) {
    const kinds = query.kinds && new Set(query.kinds)
    const entries = query.projectId ? [this.entry(principal, query.projectId)].filter(entry => !query.rootId || this.entries(principal, query.rootId).some(other => other.project.id === entry.project.id)) : this.entries(principal, query.rootId)
    const projects = entries.map(({ project, directory, workspaceDirectory }) => {
      const p = { ...project }
      if (!principal.roots.some(root => isWithin(root.directory, workspaceDirectory ?? directory))) { delete p.audit; delete p.outdated; delete p.reactDoctor }
      for (const kind of s.reportKind.options) if (this.reportSummary(project, kind).availability !== 'available') delete p[kind]
      if (p.outdated) p.outdated = configureOutdatedReport(p.outdated, defaultSettings)
      if (query.minimumSeverity === 'critical' && p.audit) p.audit = { ...p.audit, counts: { ...p.audit.counts, high: 0 }, findings: p.audit.findings.filter(finding => finding.severity === 'critical') }
      return p
    })
    const rows = projectTodos(projects).map(todo => ({ ...todo, kind: todo.kind === 'react-doctor' ? 'reactDoctor' : todo.kind, findingKeys: todo.findingKeys.slice(0, 25), findingKeysOmitted: Math.max(0, todo.findingKeys.length - 25) })).filter(todo => !kinds || kinds.has(todo.kind))
    const { cursor: _cursor, limit: _limit, ...key } = query
    return { rows: this.page(principal, ['findings', key], rows, query, this.coverage(entries.map(entry => entry.project), ['audit', 'outdated', 'reactDoctor'])), dismissalsAvailable: false as const, scoringPolicy: `Local Repos default settings: ${OUTDATED_SCORE_EXPLANATION}` }
  }
}
