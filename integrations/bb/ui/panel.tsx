import { useEffect, useState, type ReactNode } from 'react'
import { experimental_FileLink as FileLink, Markdown, UrlLink } from '@get-bb/plugin-sdk/app'
import {
  AlertTriangle, BookOpen, Bot, Camera, Code2, FileText, GitFork, Users, ChevronRight, CircleDot, ExternalLink, FolderSearch, GitBranch, GitCommitHorizontal, GitPullRequest, KeyRound,
  Loader2, Package, Play, PlugZap, RefreshCw, ScrollText, ShieldAlert, Square, Terminal, Trash2, Upload, Wrench, X,
} from 'lucide-react'
import type { z } from 'zod'
import type { PanelRead, ProjectView, ReportRow, ViewResult } from '../contract.js'
import { usePanel } from './controller.js'
import { relativeTime, REPORT_LABELS, reportStatus } from './format.js'
import * as s from './schemas.js'

export type Workspace = 'ready' | 'no-workspace' | 'host-unavailable'

export interface PanelProps {
  workspace?: Workspace
  result?: ViewResult
  loading: boolean
  refreshing: boolean
  error?: string
  onRefresh: () => void
  onOpenInLocalRepos?: (projectId: string) => void
}

const iconProps = { size: 16, className: 'lr-icon', 'aria-hidden': true } as const
const small = { size: 14, 'aria-hidden': true } as const

function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`lr-badge lr-tone-${tone}`}>{children}</span>
}

function Section({ title, icon, count, actions, children }: { title: string; icon: ReactNode; count?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="lr-card" aria-label={title}>
      <div className="lr-section-title">
        <h3><span>{icon}{title}</span></h3>
        {(count || actions) && <span className="lr-section-actions">{count && <span className="lr-count">{count}</span>}{actions}</span>}
      </div>
      {children}
    </section>
  )
}

function Notice({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="lr-card lr-notice" role="status">
      {icon}
      <div><h3>{title}</h3>{children}</div>
    </div>
  )
}

/** A button that starts Local Repos work; disabled while another operation runs. */
function Action({ icon, children, onClick, label, variant = 'outline' }: { icon?: ReactNode; children?: ReactNode; onClick: () => void; label?: string; variant?: 'outline' | 'ghost' | 'primary' }) {
  const ctl = usePanel()
  return (
    <button type="button" className={`lr-button lr-button-${variant}${children ? '' : ' lr-button-icon'}`} onClick={onClick} disabled={!!ctl?.activity} aria-label={label} title={label}>
      {icon}{children}
    </button>
  )
}

function AskAgent({ label, prompt }: { label: string; prompt: string }) {
  const ctl = usePanel()
  if (!ctl?.askAgent) return null
  return <button type="button" className="lr-button lr-button-ghost lr-button-icon" aria-label={label} title="Ask the agent" onClick={() => ctl.askAgent!(prompt)}><Bot {...small} /></button>
}

/** A project-relative path that opens in bb's file preview when the workspace is the project. */
function ProjectFile({ path, children, className = 'lr-mono' }: { path: string; children?: ReactNode; className?: string }) {
  const ctl = usePanel()
  if (!ctl?.linkFiles) return <span className={className} title={path}>{children ?? path}</span>
  return <FileLink className={`${className} lr-file-link`} title={path} target={{ kind: 'workspace', environmentId: ctl.environmentId, path }}>{children ?? path}</FileLink>
}

/** Load once when mounted, again when `key` changes. */
function useRead<T extends z.ZodType>(request: PanelRead | undefined, schema: T, key = '') {
  const ctl = usePanel()
  const [state, setState] = useState<{ value?: z.infer<T>; error?: string }>({})
  const read = ctl?.read
  const requestKey = request ? JSON.stringify(request) : ''
  useEffect(() => {
    if (!read || !requestKey) return
    let live = true
    read(JSON.parse(requestKey) as PanelRead, schema).then(value => { if (live) setState({ value }) }, error => { if (live) setState({ error: error instanceof Error ? error.message : 'Could not load.' }) })
    return () => { live = false }
  }, [read, requestKey, schema, key])
  return state
}

const formatNumber = (value: number) => value.toLocaleString()

/** Read from Local Repos the first time a disclosure opens. */
function Disclosure<T extends z.ZodType>({ summary, request, schema, children }: { summary: ReactNode; request: PanelRead; schema: T; children: (value: z.infer<T>, reload: () => void) => ReactNode }) {
  const ctl = usePanel()
  const [state, setState] = useState<{ value?: z.infer<T>; error?: string; loading?: boolean }>({})
  const [open, setOpen] = useState(false)
  if (!ctl) return null
  const fetchValue = () => {
    setState(current => ({ ...current, loading: true, error: undefined }))
    ctl.read(request, schema).then(value => setState({ value }), error => setState({ error: error instanceof Error ? error.message : 'Could not load.' }))
  }
  return (
    <details className="lr-details" onToggle={event => {
      const next = (event.currentTarget as HTMLDetailsElement).open
      setOpen(next)
      if (next && state.value === undefined && !state.loading) fetchValue()
    }}>
      <summary><ChevronRight size={14} className="lr-chevron" aria-hidden />{summary}</summary>
      {open && <div className="lr-details-body">
        {state.loading && <p className="lr-muted" role="status"><Loader2 size={14} className="lr-spin" aria-hidden /> Loading…</p>}
        {state.error && <p className="lr-error" role="alert">{state.error}</p>}
        {state.value !== undefined && !state.loading && children(state.value, fetchValue)}
      </div>}
    </details>
  )
}

/** Setup and connection messages, one per state that is not `ready`. */
export function StateNotice({ workspace, result }: Pick<PanelProps, 'workspace' | 'result'>) {
  if (workspace === 'no-workspace') return <Notice icon={<FolderSearch {...iconProps} />} title="No local checkout">This thread has no workspace folder for Local Repos to match.</Notice>
  if (workspace === 'host-unavailable') return <Notice icon={<PlugZap {...iconProps} />} title="Machine unavailable"><p>The machine running this thread did not answer. It may be offline or asleep.</p></Notice>
  if (!result) return null
  const message = result.message && <p>{result.message}</p>
  const setup = <p>In Local Repos, open <strong>Settings → Integrations</strong> and choose <strong>Set up bb</strong>.</p>
  switch (result.state) {
    case 'helper-offline':
      return <Notice icon={<PlugZap {...iconProps} />} title="Local Repos is not running"><p>Start it on this machine with <code>npm run app</code> in your Local Repos checkout.</p></Notice>
    case 'not-local-repos':
      return <Notice icon={<AlertTriangle {...iconProps} />} title="Unexpected service on the helper port">{message}<p>Check the Helper URL in this plugin's settings.</p></Notice>
    case 'mcp-disabled':
      return <Notice icon={<KeyRound {...iconProps} />} title="Finish setup in Local Repos">{setup}</Notice>
    case 'no-credential':
      return <Notice icon={<KeyRound {...iconProps} />} title="Credential needed">{message}{setup}</Notice>
    case 'unauthorized':
      return <Notice icon={<KeyRound {...iconProps} />} title="Credential rejected">{message}</Notice>
    case 'outside-roots':
      return <Notice icon={<FolderSearch {...iconProps} />} title="Folder not shared with bb">{message}<p>Connect that folder in Local Repos, then run <strong>Settings → Integrations → Set up bb</strong> again.</p></Notice>
    case 'not-scanned':
      return <Notice icon={<FolderSearch {...iconProps} />} title="Not scanned yet">{message}<p>Open Local Repos and connect or rescan the folder.</p></Notice>
    case 'not-found':
      return <Notice icon={<FolderSearch {...iconProps} />} title="Project not found">{message}</Notice>
    case 'error':
      return <Notice icon={<AlertTriangle {...iconProps} />} title="Could not read Local Repos">{message}</Notice>
    default:
      return null
  }
}

function PreviewImage({ project }: { project: ProjectView }) {
  const ctl = usePanel()
  const [src, setSrc] = useState<string>()
  const loadPreview = ctl?.loadPreview
  const capturedAt = project.preview?.capturedAt
  useEffect(() => {
    if (!loadPreview || !capturedAt) return
    let live = true
    loadPreview().then(image => { if (live && image.data) setSrc(`data:${image.mimeType ?? 'image/png'};base64,${image.data}`) }, () => {})
    return () => { live = false }
  }, [loadPreview, capturedAt])
  return src ? <img className="lr-preview" src={src} alt={`Preview of ${project.name}`} /> : null
}

function PreviewCapture({ hasPreview }: { hasPreview: boolean }) {
  const ctl = usePanel()
  const [source, setSource] = useState<'auto' | 'local' | 'website'>('auto')
  if (!ctl) return null
  return (
    <span className="lr-split">
      <Action icon={<Camera {...small} />} onClick={() => ctl.run({ type: 'preview', source }, 'Capturing preview')}>{hasPreview ? 'Refresh preview' : 'Capture preview'}</Action>
      <select className="lr-select" aria-label="Preview source" value={source} disabled={!!ctl.activity} onChange={event => setSource(event.target.value as typeof source)}>
        <option value="auto">Automatic</option>
        <option value="local">Local project</option>
        <option value="website">Project URL</option>
      </select>
    </span>
  )
}

function ProjectHeader({ project, onOpen }: { project: ProjectView; onOpen?: (id: string) => void }) {
  const ctl = usePanel()
  const match = project.match === 'main-checkout' ? 'Main checkout of this worktree' : project.match === 'inside' ? `Inside ${project.relativePath}` : project.relativePath
  return (
    <header className="lr-card">
      <PreviewImage project={project} />
      <div className="lr-card-body lr-header">
        <div className="lr-brand"><span className="lr-brand-mark" aria-hidden><i /><i /><i /></span>
          <h2 className="lr-title" title={project.name}>{project.name}</h2>
          {project.version && <span className="lr-tag lr-mono">v{project.version}</span>}
        </div>
        {project.description && <p className="lr-description">{project.description}</p>}
        <div className="lr-meta">
          {(project.match !== 'exact' || project.relativePath !== project.name) && <span className="lr-mono" title={project.relativePath}>{match}</span>}
          {project.worktreeRole && <Badge tone="info">{project.worktreeRole === 'main' ? 'Main worktree' : 'Linked worktree'}</Badge>}
          {project.packageManager && <span>{project.packageManager}</span>}
          {project.license && <span>{project.license}</span>}
          {project.author && <span>by {project.author}</span>}
          {project.homepage && /^https?:\/\//.test(project.homepage) && <UrlLink href={project.homepage}>Homepage</UrlLink>}
          {!!project.relatedCount && <span>{project.relatedCount} related {project.relatedCount === 1 ? 'package' : 'packages'}</span>}
        </div>
        {!!project.aiInstructionFiles?.length && <div className="lr-tags" aria-label="AI instruction files"><Bot size={14} className="lr-icon" aria-hidden />{project.aiInstructionFiles.map(file => <ProjectFile key={file} path={file} className="lr-tag lr-mono" />)}</div>}
        {!!project.stack.length && <div className="lr-tags" aria-label="Stack">{project.stack.map(item => <span key={item} className="lr-tag">{item}</span>)}</div>}
        <div className="lr-actions">
          {onOpen && <button type="button" className="lr-button lr-button-outline" onClick={() => onOpen(project.id)}><ExternalLink {...small} />Open in Local Repos</button>}
          {ctl?.can('capture_preview') && <PreviewCapture hasPreview={!!project.preview} />}
        </div>
      </div>
    </header>
  )
}

/** Plans are single-use and expire after ten minutes. */
function expiry(expiresAt: string, now = Date.now()) {
  const minutes = Math.round((Date.parse(expiresAt) - now) / 60_000)
  return Number.isFinite(minutes) ? minutes > 0 ? `The plan expires in ${minutes} min.` : 'The plan has expired; prepare it again.' : ''
}

const applyTool = { 'package-update': 'apply_package_update', 'vulnerability-fix': 'apply_vulnerability_fix', 'dependency-cleanup': 'delete_node_modules' } as const

function PlanReview() {
  const ctl = usePanel()
  const plan = ctl?.plan
  if (!ctl || !plan) return null
  const canApply = ctl.can(applyTool[plan.kind])
  const cleanup = plan.kind === 'dependency-cleanup'
  const nothing = !cleanup && !plan.targets.length
  const title = nothing ? 'Nothing to change' : cleanup ? 'Delete node_modules?' : plan.kind === 'vulnerability-fix' ? 'Apply this vulnerability fix?' : `Apply ${plan.level ?? ''} updates?`
  return (
    <section className="lr-card lr-plan" aria-label="Review changes">
      <div className="lr-card-body">
        <h3 className="lr-plan-title">{title}</h3>
        <p className="lr-muted">{plan.impact}</p>
        {!!plan.targets.length && <ul className="lr-list lr-plan-list" aria-label="Packages to change">
          {plan.targets.map(target => <li key={target.name} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{target.name}</span></span><span className="lr-row-aside lr-mono">{target.from} → {target.to}</span></li>)}
        </ul>}
        {!!plan.skipped.length && <p className="lr-muted">Skipped: {plan.skipped.map(item => `${item.name} (${item.reason})`).join(', ')}</p>}
        {plan.affectedProjectIds.length > 1 && <p className="lr-muted">Affects {plan.affectedProjectIds.length} projects in this package workspace.</p>}
        <p className="lr-muted">{plan.preconditions} {expiry(plan.expiresAt)}</p>
        {!nothing && !canApply && <p className="lr-error">Applying needs full control. In Local Repos, run <strong>Settings → Integrations → Set up bb</strong> with full control.</p>}
        <div className="lr-actions">
          {!nothing && canApply && <Action variant="primary" icon={cleanup ? <Trash2 {...small} /> : <Wrench {...small} />} onClick={() => ctl.run({ type: 'apply', kind: plan.kind, planId: plan.planId }, cleanup ? 'Deleting node_modules' : 'Applying package changes')}>{cleanup ? 'Delete node_modules' : 'Apply changes'}</Action>}
          <button type="button" className="lr-button lr-button-ghost" onClick={ctl.discardPlan}>{nothing ? 'Close' : 'Cancel'}</button>
        </div>
      </div>
    </section>
  )
}

function ActivityBar() {
  const ctl = usePanel()
  if (!ctl) return null
  const { activity, notice } = ctl
  const progress = activity?.operation?.progress
  return (
    <>
      <div aria-live="polite" className="lr-live">
        {activity && (
          <div className="lr-card lr-activity" role="status">
            <Loader2 size={16} className="lr-spin lr-icon" aria-hidden />
            <div className="lr-row-main">
              <span className="lr-row-title">{activity.label}</span>
              {progress && <span className="lr-row-detail">{progress.phase}{progress.detail ? ` — ${progress.detail}` : ''}{progress.total ? ` (${progress.completed ?? 0}/${progress.total})` : ''}</span>}
            </div>
            {activity.operation && (activity.operation.cancelRequested
              ? <span className="lr-row-detail">Stopping after the current step…</span>
              : <button type="button" className="lr-button lr-button-ghost" onClick={ctl.cancel}>Cancel</button>)}
          </div>
        )}
        {notice && (
          <div className={`lr-card lr-activity lr-activity-${notice.tone}`} role={notice.tone === 'danger' ? 'alert' : 'status'}>
            <span className="lr-row-main">{notice.text}</span>
            <button type="button" className="lr-button lr-button-ghost lr-button-icon" aria-label="Dismiss" onClick={ctl.dismiss}><X {...small} /></button>
          </div>
        )}
      </div>
      <PlanReview />
    </>
  )
}

function FindingsSection({ project }: { project: ProjectView }) {
  const findings = project.findings
  if (!findings?.items.length) return null
  return (
    <Section title="Needs attention" icon={<ShieldAlert {...iconProps} />} count={String(findings.total)}>
      <ul className="lr-list">
        {findings.items.map(item => (
          <li key={item.id} className="lr-row">
            <span className="lr-row-main"><span className="lr-row-title">{item.title}</span><span className="lr-row-detail" title={item.description}>{item.description}</span></span>
            <span className="lr-row-aside">
              <Badge tone={item.priority === 'critical' ? 'danger' : 'warning'}>{item.priority}</Badge>
              <AskAgent label={`Ask the agent about ${item.title}`} prompt={`Local Repos reports for ${project.name}: ${item.title}. ${item.description}\nInvestigate and fix this in the current workspace, then run the relevant checks.`} />
            </span>
          </li>
        ))}
      </ul>
      {findings.total > findings.items.length && <div className="lr-more">{findings.total - findings.items.length} more in Local Repos</div>}
    </Section>
  )
}

function GitSection({ project }: { project: ProjectView }) {
  const ctl = usePanel()
  const git = project.git
  if (!git) return null
  const pushLabel = git.unpushedCommits === undefined ? 'Unknown' : !git.hasOrigin ? 'No origin' : !git.originRefsKnown ? 'Origin not fetched' : git.unpushedCommits === 0 ? 'Up to date' : `${git.unpushedCommits} to push`
  const pushTone = git.unpushedCommits ? 'warning' : git.unpushedCommits === 0 && git.originRefsKnown ? 'good' : 'neutral'
  return (
    <Section title="Git" icon={<GitBranch {...iconProps} />}>
      <div className="lr-stats">
        <div className="lr-stat"><span className="lr-stat-label">Branch</span><span className="lr-stat-value lr-mono" title={git.branch}><span className="lr-branch-dot" aria-hidden />{git.branch ?? 'Detached'}</span></div>
        <div className="lr-stat"><span className="lr-stat-label">Working tree</span><span className="lr-stat-value">{git.dirty === undefined ? 'Unknown' : <Badge tone={git.dirty ? 'warning' : 'good'}>{git.dirty ? 'Uncommitted changes' : 'Clean'}</Badge>}</span></div>
        <div className="lr-stat"><span className="lr-stat-label">Push status</span><span className="lr-stat-value"><Badge tone={pushTone}><Upload size={12} aria-hidden />{pushLabel}</Badge></span></div>
      </div>
      {!!git.recentCommits.length && (
        <ul className="lr-list lr-bordered" aria-label="Recent commits">
          {git.recentCommits.map(commit => (
            <li key={commit.hash} className="lr-row">
              <GitCommitHorizontal {...iconProps} />
              <span className="lr-row-main"><span className="lr-row-title" title={commit.message}>{commit.message}</span><span className="lr-row-detail">{commit.author} · {relativeTime(commit.committedAt)}</span></span>
              <span className="lr-row-aside lr-mono">{commit.hash.slice(0, 7)}</span>
            </li>
          ))}
        </ul>
      )}
      {ctl?.can('get_git_history') && <ActivityChart />}
      {ctl?.can('get_git_history') && <Disclosure summary="All commits" request={{ type: 'history', section: 'commits' }} schema={s.commitHistory}>
        {first => <CommitPages first={first} />}
      </Disclosure>}
      {ctl?.can('get_git_history') && <Disclosure summary="Contributors" request={{ type: 'history', section: 'authors' }} schema={s.authorHistory}>
        {authors => authors.rows.items.length
          ? <><ul className="lr-list">{authors.rows.items.map(author => <li key={author.email} className="lr-row"><Users {...iconProps} /><span className="lr-row-main"><span className="lr-row-title">{author.name}</span><span className="lr-row-detail">{author.email}</span></span></li>)}</ul>{more(authors.rows.total, authors.rows.items.length)}</>
          : <p className="lr-muted">No contributors found.</p>}
      </Disclosure>}
      {ctl?.can('get_git_history') && <Disclosure summary="Branches" request={{ type: 'history', section: 'branches' }} schema={s.branchHistory}>
        {history => history.rows.items.length
          ? <ul className="lr-list">{history.rows.items.map(branch => <li key={branch.ref} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{branch.name}</span></span>{branch.remote && <span className="lr-row-aside">remote</span>}</li>)}</ul>
          : <p className="lr-muted">No branches.</p>}
      </Disclosure>}
    </Section>
  )
}

const ACTIVITY_WEEKS = 12

/** Commits per day for the last twelve weeks, newest week on the right. */
function ActivityChart() {
  const ctl = usePanel()
  const [days, setDays] = useState<Map<string, number>>()
  const read = ctl?.read
  useEffect(() => {
    if (!read) return
    let live = true
    void (async () => {
      const counts = new Map<string, number>()
      let cursor: string | undefined
      // The helper pages active days 25 at a time over the last year.
      for (let page = 0; page < 15; page++) {
        const result = await read({ type: 'history', section: 'activity', ...(cursor ? { cursor } : {}) }, s.activityHistory).catch(() => undefined)
        if (!result) break
        for (const row of result.rows.items) counts.set(row.date, row.count)
        if (!result.rows.nextCursor) break
        cursor = result.rows.nextCursor
      }
      if (live) setDays(counts)
    })()
    return () => { live = false }
  }, [read])
  if (!days) return null
  const today = new Date()
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  const start = new Date(end)
  // Start on a Sunday so each column is one calendar week.
  start.setUTCDate(start.getUTCDate() - (ACTIVITY_WEEKS - 1) * 7 - end.getUTCDay())
  const cells: { date: string; count: number }[] = []
  for (const day = new Date(start); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10)
    cells.push({ date, count: days.get(date) ?? 0 })
  }
  const total = cells.reduce((sum, cell) => sum + cell.count, 0)
  const max = Math.max(1, ...cells.map(cell => cell.count))
  return (
    <figure className="lr-activity-chart" aria-label={`${total} commits in the last ${ACTIVITY_WEEKS} weeks`}>
      <div className="lr-heatmap" role="img" aria-label={`Commit activity: ${total} commits in the last ${ACTIVITY_WEEKS} weeks`}>
        {cells.map(cell => <i key={cell.date} title={`${cell.date}: ${cell.count} commit${cell.count === 1 ? '' : 's'}`} data-level={cell.count === 0 ? 0 : Math.min(4, Math.ceil((cell.count / max) * 4))} />)}
      </div>
      <figcaption className="lr-row-detail">{total} commit{total === 1 ? '' : 's'} in the last {ACTIVITY_WEEKS} weeks</figcaption>
    </figure>
  )
}

function CommitPages({ first }: { first: z.infer<typeof s.commitHistory> }) {
  const ctl = usePanel()
  const [pages, setPages] = useState([first])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const last = pages[pages.length - 1]!
  const commits = pages.flatMap(page => page.rows.items)
  if (!first.available) return <p className="lr-muted">Git history is not available.</p>
  return (
    <>
      <ul className="lr-list">{commits.map(commit => (
        <li key={commit.hash} className="lr-row">
          <span className="lr-row-main"><span className="lr-row-title" title={commit.message}>{commit.message.split('\n')[0]}</span><span className="lr-row-detail">{commit.author} · {relativeTime(commit.committedAt)}</span></span>
          <span className="lr-row-aside lr-mono">{commit.hash.slice(0, 7)}</span>
        </li>))}</ul>
      {error && <p className="lr-error" role="alert">{error}</p>}
      <div className="lr-actions">
        {last.rows.nextCursor && ctl && <button type="button" className="lr-button lr-button-ghost" disabled={loading} onClick={() => {
          setLoading(true); setError(undefined)
          ctl.read({ type: 'history', section: 'commits', cursor: last.rows.nextCursor! }, s.commitHistory)
            .then(page => setPages(current => [...current, page]), reason => setError(reason instanceof Error ? reason.message : 'Could not load more.'))
            .finally(() => setLoading(false))
        }}>{loading ? 'Loading…' : 'Load more'}</button>}
        <span className="lr-muted">{commits.length} of {last.rows.total}{first.shallow ? ' · shallow clone' : ''}</span>
      </div>
    </>
  )
}

function DevSection({ project }: { project: ProjectView }) {
  const ctl = usePanel()
  const dev = project.dev
  if (!dev) return null
  const tone = dev.status === 'running' ? 'good' : dev.status === 'starting' ? 'info' : dev.status === 'error' ? 'danger' : 'neutral'
  const label = { running: 'Running', starting: 'Starting', error: 'Failed', stopped: 'Stopped' }[dev.status]
  const active = dev.status === 'running' || dev.status === 'starting'
  let actions: ReactNode
  if (ctl && active && dev.processGeneration && dev.owned !== false && ctl.can('stop_dev_server')) actions = <Action icon={<Square {...small} />} onClick={() => ctl.run({ type: 'dev-stop', processGeneration: dev.processGeneration! }, 'Stopping the dev server')}>Stop</Action>
  else if (ctl && !active && ctl.can('start_dev_server')) actions = <Action icon={<Play {...small} />} onClick={() => ctl.run({ type: 'dev-start' }, 'Starting the dev server')}>Start</Action>
  return (
    <Section title="Dev server" icon={<Play {...iconProps} />} actions={actions}>
      <div className="lr-row">
        <Badge tone={tone}><span className="lr-dot" aria-hidden />{label}</Badge>
        {dev.url && <UrlLink className="lr-row-detail lr-mono" href={dev.url}>{dev.url}</UrlLink>}
        {dev.error && <span className="lr-row-detail" title={dev.error}>{dev.error}</span>}
      </div>
      {ctl?.can('read_dev_logs') && <Disclosure summary="Server logs" request={{ type: 'dev-logs' }} schema={s.devLogs}>
        {(logs, reload) => <>
          {logs.text ? <pre className="lr-log">{logs.text}</pre> : <p className="lr-muted">No output yet.</p>}
          <div className="lr-actions"><button type="button" className="lr-button lr-button-ghost" onClick={reload}><RefreshCw {...small} />Reload logs</button>{logs.truncated && <span className="lr-muted">Showing the latest output.</span>}</div>
        </>}
      </Disclosure>}
    </Section>
  )
}

const severityTone = { critical: 'danger', high: 'danger', moderate: 'warning', low: 'neutral', info: 'neutral' } as const
const more = (total: number, shown: number) => total > shown ? <div className="lr-more">{total - shown} more in Local Repos</div> : null

function ReportRows({ detail, project }: { detail: s.ReportDetail; project: ProjectView }) {
  const ctl = usePanel()
  switch (detail.kind) {
    case 'storage':
      return detail.report ? <p className="lr-muted">node_modules {detail.report.hasNodeModules ? 'present' : 'absent'}{detail.report.partial ? ' · partial measurement' : ''}</p> : <p className="lr-muted">No measurement.</p>
    case 'audit':
      return <>{detail.rows.items.length ? <ul className="lr-list">{detail.rows.items.map(row => (
        <li key={`${row.name}-${row.title}`} className="lr-row">
          <span className="lr-row-main">
            <span className="lr-row-title"><span className="lr-mono">{row.name}</span> · {row.title}</span>
            <span className="lr-row-detail">{row.range ? `Affected ${row.range}` : ''}{row.fixTarget ? ` · fix: ${row.fixTarget.name}@${row.fixTarget.version}${row.fixTarget.isSemVerMajor ? ' (major)' : ''}` : row.fixAvailable === false ? ' · no fix available' : ''}</span>
          </span>
          <span className="lr-row-aside">
            <Badge tone={severityTone[row.severity]}>{row.severity}</Badge>
            {row.url && <UrlLink href={row.url} className="lr-button lr-button-ghost lr-button-icon" aria-label={`Advisory for ${row.name}`}><ExternalLink {...small} /></UrlLink>}
            {ctl?.can('prepare_vulnerability_fix') && row.fixAvailable !== false && <Action icon={<Wrench {...small} />} label={`Prepare a fix for ${row.name}`}
              onClick={() => ctl.run({ type: 'prepare', kind: 'vulnerability-fix', finding: { name: row.name, title: row.title, ...(row.range ? { range: row.range } : {}), ...(row.url ? { url: row.url } : {}) } }, `Preparing a fix for ${row.name}`)} />}
            <AskAgent label={`Ask the agent to fix ${row.name}`} prompt={`Fix the ${row.severity} vulnerability in ${row.name}${row.range ? ` (${row.range})` : ''} for ${project.name}: ${row.title}${row.url ? ` (${row.url})` : ''}. Prefer the smallest safe dependency change and run the tests.`} />
          </span>
        </li>))}</ul> : <p className="lr-muted">No vulnerabilities in this report.</p>}{more(detail.rows.total, detail.rows.items.length)}</>
    case 'outdated':
      return <>{detail.rows.items.length ? <ul className="lr-list">{detail.rows.items.map(row => row.rowKind === 'finding'
        ? <li key={row.name} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{row.name}</span></span><span className="lr-row-aside lr-mono">{row.current} → {row.latest}<Badge tone={row.change === 'major' ? 'warning' : 'neutral'}>{row.change}</Badge></span></li>
        : <li key={row.name} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{row.name}</span><span className="lr-row-detail">{row.reason}</span></span></li>)}</ul> : <p className="lr-muted">Everything is current.</p>}{more(detail.rows.total, detail.rows.items.length)}</>
    case 'unused':
      return <>{detail.rows.items.length ? <ul className="lr-list">{detail.rows.items.map(row => <li key={`${row.kind}-${row.name}`} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{row.name}</span><span className="lr-row-detail">{row.kind}</span></span><span className="lr-row-aside lr-mono">{row.version}</span></li>)}</ul> : <p className="lr-muted">Nothing unused.</p>}{more(detail.rows.total, detail.rows.items.length)}</>
    case 'reactDoctor':
      return <>{detail.rows.items.length ? <ul className="lr-list">{detail.rows.items.map(row => <li key={`${row.filePath}:${row.line}:${row.rule}`} className="lr-row"><span className="lr-row-main"><span className="lr-row-title">{row.message}</span><span className="lr-row-detail lr-mono">{row.filePath}:{row.line} · {row.rule}</span></span><span className="lr-row-aside"><Badge tone={row.severity === 'error' ? 'danger' : 'warning'}>{row.severity}</Badge></span></li>)}</ul> : <p className="lr-muted">No diagnostics.</p>}{more(detail.rows.total, detail.rows.items.length)}</>
    case 'lighthouse':
      return <>
        {detail.report && <div className="lr-stats">{detail.report.categories.map(category => <div key={category.id} className="lr-stat"><span className="lr-stat-label">{category.title}</span><span className="lr-stat-value">{category.score === null ? '—' : Math.round(category.score)}</span></div>)}</div>}
        {!!detail.rows.items.length && <ul className="lr-list">{detail.rows.items.map(row => <li key={row.id} className="lr-row"><span className="lr-row-main"><span className="lr-row-title">{row.title}</span>{row.displayValue && <span className="lr-row-detail">{row.displayValue}</span>}</span>{row.score !== null && <span className="lr-row-aside">{Math.round(row.score * 100)}</span>}</li>)}</ul>}
        {more(detail.rows.total, detail.rows.items.length)}
      </>
  }
}

function HealthRow({ row, project }: { row: ReportRow; project: ProjectView }) {
  const ctl = usePanel()
  const status = reportStatus(row)
  const age = row.availability === 'available' || row.availability === 'invalidated' ? relativeTime(row.measuredAt) : undefined
  const canRun = !!ctl && ctl.can('run_check') && ctl.supportedChecks.includes(row.kind)
  const line = (
    <div className="lr-row">
      <span className="lr-row-main">
        <span className="lr-row-title">{REPORT_LABELS[row.kind]}</span>
        {(age || row.invalidationReason) && <span className="lr-row-detail" title={row.invalidationReason}>{row.invalidationReason ?? `Checked ${age}`}</span>}
      </span>
      <span className="lr-row-aside">
        <Badge tone={status.tone}>{status.label}</Badge>
        {canRun && <Action icon={<RefreshCw {...small} />} label={`Run ${REPORT_LABELS[row.kind]}`} onClick={() => ctl!.run({ type: 'check', check: row.kind }, `Running ${REPORT_LABELS[row.kind].toLowerCase()}`)} />}
      </span>
    </div>
  )
  return (
    <li className="lr-row-group">
      {line}
      {ctl && row.availability === 'available' && row.kind !== 'storage' && <Disclosure summary="Details" request={{ type: 'report', kind: row.kind }} schema={s.reportDetail}>
        {detail => <ReportRows detail={detail} project={project} />}
      </Disclosure>}
    </li>
  )
}

function RemoteActivityRow({ project }: { project: ProjectView }) {
  const ctl = usePanel()
  const remote = project.remoteActivity
  if (!remote) return null
  const failed = remote.lastAttempt?.status === 'failed'
  return (
    <li className="lr-row-group">
      <div className="lr-row">
        <span className="lr-row-main">
          <span className="lr-row-title">Issues and pull requests</span>
          {remote.scannedAt && <span className="lr-row-detail">Checked {relativeTime(remote.scannedAt)}</span>}
        </span>
        <span className="lr-row-aside">
          {remote.available
            ? <Badge tone="neutral"><GitPullRequest size={12} aria-hidden />{remote.issues} issues · {remote.pullRequests} PRs</Badge>
            : <Badge tone={failed ? 'warning' : 'neutral'}>{failed ? 'Last check failed' : 'Not checked yet'}</Badge>}
          {remote.repository && <UrlLink href={remote.repository} className="lr-button lr-button-ghost lr-button-icon" aria-label="Open the repository"><ExternalLink {...small} /></UrlLink>}
          {ctl?.can('check_remote_activity') && <Action icon={<RefreshCw {...small} />} label="Check issues and pull requests" onClick={() => ctl.run({ type: 'check', check: 'remoteActivity' }, 'Checking issues and pull requests')} />}
        </span>
      </div>
    </li>
  )
}

function HealthSection({ project }: { project: ProjectView }) {
  const rows = project.reports.filter(row => row.availability !== 'unsupported')
  if (!rows.length && !project.remoteActivity) return null
  return (
    <Section title="Health" icon={<CircleDot {...iconProps} />}>
      <ul className="lr-list">{rows.map(row => <HealthRow key={row.kind} row={row} project={project} />)}<RemoteActivityRow project={project} /></ul>
    </Section>
  )
}

function MaintenanceSection() {
  const ctl = usePanel()
  if (!ctl || !(ctl.can('prepare_package_update') || ctl.can('prepare_dependency_cleanup'))) return null
  return (
    <Section title="Maintenance" icon={<Wrench {...iconProps} />}>
      <div className="lr-card-body">
        <p className="lr-muted lr-flush">Each action prepares a plan first. Nothing changes until you review it and choose Apply. Version ranges are kept and install scripts stay disabled.</p>
        <div className="lr-actions">
          {ctl.can('prepare_package_update') && <>
            <Action icon={<Package {...small} />} onClick={() => ctl.run({ type: 'prepare', kind: 'package-update', level: 'patch' }, 'Preparing patch updates')}>Patch updates</Action>
            <Action icon={<Package {...small} />} onClick={() => ctl.run({ type: 'prepare', kind: 'package-update', level: 'minor' }, 'Preparing minor updates')}>Minor updates</Action>
          </>}
          {ctl.can('prepare_dependency_cleanup') && <Action icon={<Trash2 {...small} />} onClick={() => ctl.run({ type: 'prepare', kind: 'dependency-cleanup' }, 'Preparing node_modules cleanup')}>Delete node_modules</Action>}
        </div>
      </div>
    </Section>
  )
}

function ScriptsSection({ project }: { project: ProjectView }) {
  const ctl = usePanel()
  const scripts = project.scripts
  if (!scripts?.items.length) return null
  return (
    <Section title="Scripts" icon={<ScrollText {...iconProps} />} count={String(scripts.total)}>
      <ul className="lr-list">
        {scripts.items.map(script => (
          <li key={script.name} className="lr-row">
            <span className="lr-row-main"><span className="lr-row-title lr-mono">{script.name}</span><span className="lr-row-detail lr-mono" title={script.command}>{script.command}{script.commandTruncated ? '…' : ''}</span></span>
            <span className="lr-row-aside">
              {script.category}
              {ctl?.runScript && <button type="button" className="lr-button lr-button-ghost lr-button-icon" aria-label={`Run ${script.name} in a terminal`} title="Run in a terminal" onClick={() => ctl.runScript!(script.name)}><Terminal {...small} /></button>}
            </span>
          </li>
        ))}
      </ul>
      {scripts.total > scripts.items.length && <div className="lr-more">{scripts.total - scripts.items.length} more in Local Repos</div>}
    </Section>
  )
}

function CodeSection() {
  const ctl = usePanel()
  const { value: metrics } = useRead(ctl?.can('get_code_metrics') ? { type: 'code-metrics' } : undefined, s.codeMetrics)
  if (!metrics?.available || !metrics.totalFiles) return null
  const top = metrics.languages.slice(0, 6)
  const rest = metrics.languages.slice(6).reduce((sum, language) => sum + language.lines, 0)
  const shares = [...top.map(language => ({ name: language.name, lines: language.lines, files: language.files })), ...(rest ? [{ name: 'Other', lines: rest, files: 0 }] : [])]
  const median = metrics.fileStatistics?.median
  return (
    <Section title="Code" icon={<Code2 {...iconProps} />} count={metrics.partial ? 'partial' : undefined}>
      <div className="lr-stats">
        <div className="lr-stat"><span className="lr-stat-label">Lines</span><span className="lr-stat-value">{formatNumber(metrics.totalLines)}</span></div>
        <div className="lr-stat"><span className="lr-stat-label">Files</span><span className="lr-stat-value">{formatNumber(metrics.totalFiles)}</span></div>
        {median !== null && median !== undefined && <div className="lr-stat"><span className="lr-stat-label">Median file</span><span className="lr-stat-value">{formatNumber(Math.round(median))} lines</span></div>}
      </div>
      <ul className="lr-list lr-bordered lr-languages" aria-label="Languages">
        {shares.map(language => {
          const percent = metrics.totalLines ? (language.lines / metrics.totalLines) * 100 : 0
          return (
            <li key={language.name} className="lr-row">
              <span className="lr-row-main">
                <span className="lr-row-title">{language.name}</span>
                <span className="lr-bar" aria-hidden><i style={{ width: `${Math.max(1, percent)}%` }} /></span>
              </span>
              <span className="lr-row-aside">{percent < 1 ? '<1' : Math.round(percent)}% · {formatNumber(language.lines)}</span>
            </li>
          )
        })}
      </ul>
      {!!metrics.largestFiles.length && <details className="lr-details">
        <summary><ChevronRight size={14} className="lr-chevron" aria-hidden />Largest files</summary>
        <div className="lr-details-body"><ul className="lr-list">{metrics.largestFiles.map(file => <li key={file.path} className="lr-row"><span className="lr-row-main"><ProjectFile path={file.path} className="lr-row-title lr-mono" /><span className="lr-row-detail">{file.language}</span></span><span className="lr-row-aside">{formatNumber(file.lines)} lines</span></li>)}</ul></div>
      </details>}
      {!!metrics.warnings.length && <p className="lr-muted lr-pad">{metrics.warnings[0]}</p>}
    </Section>
  )
}

function DocumentRow({ file }: { file: z.infer<typeof s.documents>['files'][number] }) {
  const ctl = usePanel()
  if (!file.available) return <li className="lr-row"><FileText {...iconProps} /><span className="lr-row-main"><span className="lr-row-title lr-mono">{file.path}</span><span className="lr-row-detail">{file.unavailable}</span></span></li>
  if (ctl?.linkFiles || !ctl?.can('read_document')) return <li className="lr-row"><FileText {...iconProps} /><span className="lr-row-main"><ProjectFile path={file.path} className="lr-row-title lr-mono" /></span></li>
  return (
    <li className="lr-row-group">
      <Disclosure summary={<span className="lr-mono">{file.path}</span>} request={{ type: 'document', path: file.path }} schema={s.documentChunk}>
        {chunk => <><div className="lr-markdown"><Markdown content={chunk.text} /></div>{chunk.truncated && <div className="lr-more">Continued in Local Repos</div>}</>}
      </Disclosure>
    </li>
  )
}

function DocsSection() {
  const ctl = usePanel()
  const { value } = useRead(ctl?.can('list_documents') ? { type: 'documents' } : undefined, s.documents)
  if (!value?.files.length) return null
  return (
    <Section title="Documentation" icon={<FileText {...iconProps} />} count={String(value.files.length)}>
      <ul className="lr-list">{value.files.map(file => <DocumentRow key={file.path} file={file} />)}</ul>
    </Section>
  )
}

function WorktreesSection({ project }: { project: ProjectView }) {
  const worktrees = project.worktrees
  if (!worktrees?.length) return null
  return (
    <Section title="Worktrees" icon={<GitFork {...iconProps} />} count={String(worktrees.length)}>
      <ul className="lr-list">{worktrees.map(tree => (
        <li key={tree.projectId} className="lr-row">
          <span className="lr-row-main">
            <span className="lr-row-title lr-mono">{tree.branch ?? 'Detached HEAD'}</span>
            {tree.path && <span className="lr-row-detail lr-mono">{tree.path}</span>}
          </span>
          <span className="lr-row-aside">
            {tree.projectId === project.id && <Badge tone="info">This project</Badge>}
            <Badge tone="neutral">{tree.role}</Badge>
            {tree.dirty !== undefined && <Badge tone={tree.dirty ? 'warning' : 'good'}>{tree.dirty ? 'Changes' : 'Clean'}</Badge>}
          </span>
        </li>))}</ul>
    </Section>
  )
}

function ReferenceSection() {
  const ctl = usePanel()
  if (!ctl) return null
  const packages = ctl.can('list_dependencies'), readme = ctl.can('read_readme')
  if (!packages && !readme) return null
  return (
    <Section title="Project" icon={<BookOpen {...iconProps} />}>
      {readme && <Disclosure summary="README" request={{ type: 'readme' }} schema={s.readme}>
        {value => value.available
          ? <><div className="lr-markdown"><Markdown content={value.text} /></div>{value.truncated && <div className="lr-more">Continued in Local Repos</div>}</>
          : <p className="lr-muted">This project has no README.</p>}
      </Disclosure>}
      {packages && <Disclosure summary="Packages" request={{ type: 'dependencies' }} schema={s.dependencies}>
        {value => value.items.length
          ? <><ul className="lr-list">{value.items.map(item => <li key={`${item.kind}-${item.name}`} className="lr-row"><span className="lr-row-main"><span className="lr-row-title lr-mono">{item.name}</span><span className="lr-row-detail">{item.kind}</span></span><span className="lr-row-aside lr-mono">{item.version}</span></li>)}</ul>{more(value.total, value.items.length)}</>
          : <p className="lr-muted">No declared packages.</p>}
      </Disclosure>}
    </Section>
  )
}

function Loading() {
  return <div className="lr-card lr-card-body" aria-busy="true" aria-label="Loading Local Repos"><div className="lr-skeleton" style={{ width: '45%' }} /><div className="lr-skeleton" /><div className="lr-skeleton" style={{ width: '70%' }} /></div>
}

/** The whole tab body. Actions come from a PanelProvider; without one, the panel only displays. */
export function Panel({ workspace, result, loading, refreshing, error, onRefresh, onOpenInLocalRepos }: PanelProps) {
  const project = result?.state === 'ready' ? result.project : undefined
  return (
    <>
      {loading && !result && !workspace ? <Loading /> : error && !result && !workspace
        ? <Notice icon={<AlertTriangle {...iconProps} />} title="Could not load Local Repos"><p>{error}</p></Notice>
        : project ? (
          <>
            <ProjectHeader project={project} onOpen={onOpenInLocalRepos} />
            <ActivityBar />
            <FindingsSection project={project} />
            <GitSection project={project} />
            <DevSection project={project} />
            <HealthSection project={project} />
            <MaintenanceSection />
            <ScriptsSection project={project} />
            <CodeSection />
            <DocsSection />
            <WorktreesSection project={project} />
            <ReferenceSection />
          </>
        ) : <StateNotice workspace={workspace === 'ready' ? undefined : workspace} result={result} />}
      <footer className="lr-footer">
        <span>{result ? `Read ${relativeTime(result.readAt)}${result.helper ? ` · Local Repos ${result.helper.appVersion}` : ''}` : ''}</span>
        <button type="button" className="lr-button lr-button-ghost lr-button-icon" onClick={onRefresh} disabled={refreshing} aria-label="Refresh Local Repos data" title="Refresh">
          {refreshing ? <Loader2 size={14} className="lr-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />}
        </button>
      </footer>
    </>
  )
}
