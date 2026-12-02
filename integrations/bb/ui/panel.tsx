import type { ReactNode } from 'react'
import { UrlLink } from '@get-bb/plugin-sdk/app'
import {
  AlertTriangle, CircleDot, ExternalLink, FolderSearch, GitBranch, GitCommitHorizontal, KeyRound, Loader2, Play, PlugZap,
  RefreshCw, ScrollText, ShieldAlert, Upload,
} from 'lucide-react'
import type { ProjectView, ReportRow, ViewResult } from '../contract.js'
import { relativeTime, REPORT_LABELS, reportStatus } from './format.js'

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

function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`lr-badge lr-tone-${tone}`}>{children}</span>
}

function Section({ title, icon, count, children }: { title: string; icon: ReactNode; count?: string; children: ReactNode }) {
  return (
    <section className="lr-card" aria-label={title}>
      <h3 className="lr-section-title"><span>{icon}{title}</span>{count && <span className="lr-count">{count}</span>}</h3>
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

const iconProps = { size: 16, className: 'lr-icon', 'aria-hidden': true } as const

/** Setup and connection messages, one per state that is not `ready`. */
export function StateNotice({ workspace, result }: Pick<PanelProps, 'workspace' | 'result'>) {
  if (workspace === 'no-workspace') return <Notice icon={<FolderSearch {...iconProps} />} title="No local checkout">This thread has no workspace folder for Local Repos to match.</Notice>
  if (workspace === 'host-unavailable') return <Notice icon={<PlugZap {...iconProps} />} title="Machine unavailable"><p>The machine running this thread did not answer. It may be offline or asleep.</p></Notice>
  if (!result) return null
  const message = result.message && <p>{result.message}</p>
  switch (result.state) {
    case 'helper-offline':
      return <Notice icon={<PlugZap {...iconProps} />} title="Local Repos is not running"><p>Start it on this machine with <code>npm run app</code> in your Local Repos checkout.</p></Notice>
    case 'not-local-repos':
      return <Notice icon={<AlertTriangle {...iconProps} />} title="Unexpected service on the helper port">{message}<p>Check the Helper URL in this plugin's settings.</p></Notice>
    case 'mcp-disabled':
      return <Notice icon={<KeyRound {...iconProps} />} title="Finish setup in Local Repos"><p>In Local Repos, open <strong>Settings → Integrations</strong> and choose <strong>Set up bb</strong>.</p></Notice>
    case 'no-credential':
      return <Notice icon={<KeyRound {...iconProps} />} title="Credential needed">{message}<p>In Local Repos, open <strong>Settings → Integrations</strong> and choose <strong>Set up bb</strong>.</p></Notice>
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

function ProjectHeader({ project, onOpen }: { project: ProjectView; onOpen?: (id: string) => void }) {
  const match = project.match === 'main-checkout' ? 'Main checkout of this worktree' : project.match === 'inside' ? `Inside ${project.relativePath}` : project.relativePath
  return (
    <header className="lr-card lr-card-body lr-header">
      <div className="lr-title-row">
        <div className="lr-brand"><span className="lr-brand-mark" aria-hidden><i /><i /><i /></span>
          <h2 className="lr-title" title={project.name}>{project.name}</h2>
          {project.version && <span className="lr-tag lr-mono">v{project.version}</span>}
        </div>
        {onOpen && <button type="button" className="lr-button lr-button-outline" onClick={() => onOpen(project.id)}><ExternalLink size={14} aria-hidden />Open in Local Repos</button>}
      </div>
      {project.description && <p className="lr-description">{project.description}</p>}
      <div className="lr-meta">
        {(project.match !== 'exact' || project.relativePath !== project.name) && <span className="lr-mono" title={project.relativePath}>{match}</span>}
        {project.worktreeRole && <Badge tone="info">{project.worktreeRole === 'main' ? 'Main worktree' : 'Linked worktree'}</Badge>}
        {project.packageManager && <span>{project.packageManager}</span>}
      </div>
      {!!project.stack.length && <div className="lr-tags" aria-label="Stack">{project.stack.map(item => <span key={item} className="lr-tag">{item}</span>)}</div>}
    </header>
  )
}

function GitSection({ project }: { project: ProjectView }) {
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
        <ul className="lr-list" aria-label="Recent commits" style={{ borderTop: '1px solid var(--lr-border)' }}>
          {git.recentCommits.map(commit => (
            <li key={commit.hash} className="lr-row">
              <GitCommitHorizontal {...iconProps} />
              <span className="lr-row-main"><span className="lr-row-title" title={commit.message}>{commit.message}</span><span className="lr-row-detail">{commit.author} · {relativeTime(commit.committedAt)}</span></span>
              <span className="lr-row-aside lr-mono">{commit.hash.slice(0, 7)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function DevSection({ project }: { project: ProjectView }) {
  const dev = project.dev
  if (!dev) return null
  const tone = dev.status === 'running' ? 'good' : dev.status === 'starting' ? 'info' : dev.status === 'error' ? 'danger' : 'neutral'
  const label = { running: 'Running', starting: 'Starting', error: 'Failed', stopped: 'Stopped' }[dev.status]
  return (
    <Section title="Dev server" icon={<Play {...iconProps} />}>
      <div className="lr-row">
        <Badge tone={tone}><span className="lr-dot" aria-hidden />{label}</Badge>
        {dev.url && <UrlLink className="lr-row-detail lr-mono" href={dev.url}>{dev.url}</UrlLink>}
        {dev.error && <span className="lr-row-detail" title={dev.error}>{dev.error}</span>}
      </div>
    </Section>
  )
}

function HealthRow({ row }: { row: ReportRow }) {
  const status = reportStatus(row)
  const age = row.availability === 'available' || row.availability === 'invalidated' ? relativeTime(row.measuredAt) : undefined
  return (
    <li className="lr-row">
      <span className="lr-row-main">
        <span className="lr-row-title">{REPORT_LABELS[row.kind]}</span>
        {(age || row.invalidationReason) && <span className="lr-row-detail" title={row.invalidationReason}>{row.invalidationReason ?? `Checked ${age}`}</span>}
      </span>
      <span className="lr-row-aside"><Badge tone={status.tone}>{status.label}</Badge></span>
    </li>
  )
}

function HealthSection({ project }: { project: ProjectView }) {
  const rows = project.reports.filter(row => row.availability !== 'unsupported')
  if (!rows.length) return null
  return (
    <Section title="Health" icon={<CircleDot {...iconProps} />}>
      <ul className="lr-list">{rows.map(row => <HealthRow key={row.kind} row={row} />)}</ul>
    </Section>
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
            <span className="lr-row-aside"><Badge tone={item.priority === 'critical' ? 'danger' : 'warning'}>{item.priority}</Badge></span>
          </li>
        ))}
      </ul>
      {findings.total > findings.items.length && <div className="lr-more">{findings.total - findings.items.length} more in Local Repos</div>}
    </Section>
  )
}

function ScriptsSection({ project }: { project: ProjectView }) {
  const scripts = project.scripts
  if (!scripts?.items.length) return null
  return (
    <Section title="Scripts" icon={<ScrollText {...iconProps} />} count={String(scripts.total)}>
      <ul className="lr-list">
        {scripts.items.map(script => (
          <li key={script.name} className="lr-row">
            <span className="lr-row-main"><span className="lr-row-title lr-mono">{script.name}</span><span className="lr-row-detail lr-mono" title={script.command}>{script.command}{script.commandTruncated ? '…' : ''}</span></span>
            <span className="lr-row-aside">{script.category}</span>
          </li>
        ))}
      </ul>
      {scripts.total > scripts.items.length && <div className="lr-more">{scripts.total - scripts.items.length} more in Local Repos</div>}
    </Section>
  )
}

function Loading() {
  return <div className="lr-card lr-card-body" aria-busy="true" aria-label="Loading Local Repos"><div className="lr-skeleton" style={{ width: '45%' }} /><div className="lr-skeleton" /><div className="lr-skeleton" style={{ width: '70%' }} /></div>
}

/** The whole tab body. Presentational: data and callbacks come from app.tsx. */
export function Panel({ workspace, result, loading, refreshing, error, onRefresh, onOpenInLocalRepos }: PanelProps) {
  const project = result?.state === 'ready' ? result.project : undefined
  return (
    <>
      {loading && !result && !workspace ? <Loading /> : error && !result && !workspace
        ? <Notice icon={<AlertTriangle {...iconProps} />} title="Could not load Local Repos"><p>{error}</p></Notice>
        : project ? (
          <>
            <ProjectHeader project={project} onOpen={onOpenInLocalRepos} />
            <FindingsSection project={project} />
            <GitSection project={project} />
            <DevSection project={project} />
            <HealthSection project={project} />
            <ScriptsSection project={project} />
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
