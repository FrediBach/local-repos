import type { DesktopAppId, TerminalId } from './lib/desktop-apps'

export interface OpenProjectRequest {
  app: DesktopAppId | 'folder'
}

export interface RunProjectScriptRequest {
  name: string
  command: string
  terminal?: TerminalId
}

export type PreviewMode = 'auto' | 'local' | 'website'
export type PreviewKind = 'screenshot' | 'og-image' | 'logo' | 'favicon'

export interface GitCommit {
  hash: string
  author: string
  email: string
  committedAt: string
  message: string
}
export interface GitHistoryQuery {
  branch?: string
  author?: string
  offset?: number
}
export interface GitHistory {
  available: boolean
  branches: { ref: string; name: string; remote: boolean }[]
  authors: { name: string; email: string }[]
  commits: GitCommit[]
  total: number
  offset: number
  hasMore: boolean
  activity: { date: string; count: number }[]
  from: string
  to: string
  shallow: boolean
}

export interface GitDayQuery {
  from: string
  to: string
}
export interface GitDayCommit extends GitCommit {
  /** Branches containing the commit now; Git does not record its original branch. */
  branches: GitHistory['branches']
}
export interface GitDay {
  available: boolean
  shallow: boolean
  commits: GitDayCommit[]
}

export interface GitPushStatus {
  available: boolean
  hasOrigin: boolean
  originRefsKnown: boolean
  unpushedCommits: number
  dirty: boolean
  shallow: boolean
  checkedAt: string
}

export interface RepositoryGitScope {
  rootId: string
  repositoryId: string
  projectIds: string[]
}
export interface RepositoryGitCoverage {
  repositoryId: string
  coverage: 'complete' | 'partial'
  warnings?: string[]
}
export interface RepositoryGitHistory extends GitHistory, RepositoryGitCoverage {}
export interface RepositoryGitDay extends GitDay, RepositoryGitCoverage {}
export interface RepositoryGitPushStatus extends GitPushStatus, RepositoryGitCoverage {
  checkouts: { worktreeId: string; projectId: string; path: string; dirty?: boolean; error?: string }[]
}

/** Git relationships are independent of package workspace membership. */
export type GitContext = { state: 'unresolved' } | {
  state: 'verified'
  repositoryId: string
  worktreeId: string
  checkoutPath: string
  projectPath: string
  role: 'main' | 'linked'
}
export interface GitWorktree {
  id: string
  /** Relative to the connected root, or informational absolute path outside it. */
  path: string
  role: 'main' | 'linked' | 'bare'
  availability: 'available' | 'outside' | 'missing' | 'unavailable' | 'unscanned'
  projectId?: string
  branch?: string
  head?: string
  detached?: boolean
  unborn?: boolean
  locked?: boolean
  lockReason?: string
  prunable?: boolean
  pruneReason?: string
  dirty?: boolean
}
export interface GitRepository {
  id: string
  name: string
  checkedAt: string
  status: 'complete' | 'partial' | 'unavailable'
  error?: string
  worktrees: GitWorktree[]
}

export interface ProjectDependency {
  name: string
  version: string
  kind: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies'
}

export interface ProjectStorage {
  totalBytes: number
  nodeModulesBytes: number
  hasNodeModules: boolean
  measuredAt: string
  partial: boolean
}

export type AuditSeverity = 'info' | 'low' | 'moderate' | 'high' | 'critical'
export interface AuditFinding {
  name: string
  severity: AuditSeverity
  range?: string
  title: string
  url?: string
  fixAvailable?: boolean
  fixTarget?: { name: string; version: string; isSemVerMajor?: boolean }
  patchedRange?: string
  direct?: boolean
  identifiers?: string[]
  suppression?: { source: string; ids: string[]; reason?: string }
}
export type AuditFixRequest = Pick<AuditFinding, 'name' | 'title' | 'range' | 'url'>
export interface PackageAudit {
  manager: RepoProject['packageManager']
  scannedAt: string
  counts: Record<AuditSeverity, number>
  findings: AuditFinding[]
  /** Counts before project ignore rules; counts above contain active findings. */
  originalCounts?: Record<AuditSeverity, number>
  warnings?: string[]
}

export type OutdatedLevel = 'current' | 'low' | 'moderate' | 'high'
export interface PackageUpdate {
  level: 'minor' | 'patch'
  updatedAt: string
  packages: { name: string; from: string; to: string }[]
  skipped: { name: string; reason: string }[]
}
export interface OutdatedFinding {
  name: string
  current: string
  wanted?: string
  latest: string
  kind?: ProjectDependency['kind']
  change: 'major' | 'minor' | 'patch' | 'prerelease'
  majorGap: number
  score: number
}
export interface PackageOutdated {
  manager: RepoProject['packageManager']
  scannedAt: string
  findings: OutdatedFinding[]
  score: number
  level: OutdatedLevel
  skipped?: { name: string; reason: string }[]
}

export interface PackageUnused {
  scannedAt: string
  knipVersion: string
  findings: (ProjectDependency & { line?: number })[]
  warning?: string
}

export interface ReactDoctorFinding {
  filePath: string
  line: number
  column: number
  rule: string
  plugin: string
  severity: 'error' | 'warning'
  message: string
  help: string
  category: string
  url?: string
}

export interface ReactDoctorReport {
  scannedAt: string
  version: string
  score: number | null
  label: string
  findings: ReactDoctorFinding[]
  warning?: string
}

export type LighthouseCategoryId = 'performance' | 'accessibility' | 'best-practices' | 'seo'

export interface LighthouseCategory {
  id: LighthouseCategoryId
  title: string
  /** Lighthouse category score on a 0–100 scale; null means unavailable. */
  score: number | null
}

export interface LighthouseAudit {
  id: string
  title: string
  description: string
  /** Individual audit score on Lighthouse's original 0–1 scale. */
  score: number | null
  scoreDisplayMode: string
  categories: LighthouseCategoryId[]
  displayValue?: string
  numericValue?: number
  numericUnit?: string
  explanation?: string
  /** Bounded, text-only diagnostic rows; never executable report HTML. */
  details?: {
    headings: { key: string; label: string }[]
    items: Record<string, string>[]
    omitted?: number
  }
}

export interface LighthouseReport {
  scannedAt: string
  version: string
  requestedUrl: string
  url: string
  formFactor: 'mobile' | 'desktop'
  categories: LighthouseCategory[]
  audits: LighthouseAudit[]
  warnings: string[]
}

export interface RemoteActivityReport {
  repository: string
  scannedAt: string
  /** Complete open-item snapshots. GitHub issues exclude pull requests. */
  issues: number[]
  pullRequests: number[]
}

export const reportKinds = ['storage', 'audit', 'outdated', 'unused', 'reactDoctor', 'lighthouse', 'remoteActivity'] as const
export type HelperReportKind = typeof reportKinds[number]
export interface HelperReportState {
  helperInstanceId: string
  revision: number
  validity: 'available' | 'missing' | 'invalidated' | 'unknown'
  reason?: string
}
export interface DevProcessStatus {
  status: 'stopped' | 'starting' | 'running' | 'error'
  url?: string
  error?: string
  owned: boolean
  processGeneration?: string
}
export interface HelperActivity {
  operationId: string
  kind: string
  projectIds: string[]
  progress?: ScanProgress
}
export interface WorkspaceState {
  rootId: string
  helperInstanceId: string
  revision: number
  resetRequired: boolean
  registered: boolean
  projects: RepoProject[]
  repositories?: GitRepository[]
  activeOperations: HelperActivity[]
  warnings: string[]
}

export interface ProjectDocument {
  /** Path relative to the project root, using forward slashes. */
  path: string
  content?: string
  unavailable?: string
}

export interface ProjectDocumentation {
  files: ProjectDocument[]
  warnings: string[]
}

export interface CodeFileStatistics {
  average: number | null
  min: number | null
  max: number | null
  median: number | null
}

export interface CodeLineBucket {
  minLines: number
  maxLines: number
  files: number
}

export interface CodeLargeFile {
  /** Relative to this project's directory. */
  path: string
  language: string
  lines: number
}

export interface CodeMetrics {
  scannedAt: string
  totalLines: number
  totalFiles: number
  /** Older cached scans omit per-file statistics. Empty scans use null values. */
  fileStatistics?: CodeFileStatistics
  distribution?: CodeLineBucket[]
  largestFiles?: CodeLargeFile[]
  languages: { name: string; lines: number; files: number; fileStatistics?: CodeFileStatistics; distribution?: CodeLineBucket[]; largestFiles?: CodeLargeFile[] }[]
  partial: boolean
  warnings: string[]
}

export interface RepoProject {
  gitContext?: GitContext
  reportState?: Partial<Record<HelperReportKind, HelperReportState>>
  id: string
  name: string
  dirName: string
  relativePath: string
  monorepo?: {
    id: string; name: string; relativePath: string; packagePath: string
    /** False for discovered subprojects that do not share a declared package workspace. */
    declaredWorkspace?: boolean
  }
  workspacePackageCount?: number
  description: string
  readme?: string
  documentation?: ProjectDocumentation
  codeMetrics?: CodeMetrics
  version?: string
  author?: string
  license?: string
  homepage?: string
  previewUrl?: string
  aiInstructionFiles?: string[]
  stack: string[]
  /** User labels, attached from browser preferences rather than repository scans. */
  tags?: string[]
  scripts: Record<string, string>
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun'
  dependencies?: ProjectDependency[]
  hasPackageJson?: boolean
  packageFingerprint?: string
  storage?: ProjectStorage
  audit?: PackageAudit
  outdated?: PackageOutdated
  unused?: PackageUnused
  reactDoctor?: ReactDoctorReport
  lighthouse?: LighthouseReport
  remoteActivity?: RemoteActivityReport
  packageUpdate?: PackageUpdate
  git?: {
    branch?: string
    /** Up to five commits reachable from HEAD, captured by helper metadata scans. */
    recentCommits?: Pick<GitCommit, 'hash' | 'message' | 'committedAt'>[]
    commit?: string
    message?: string
    committedAt?: string
    origin?: string
    dirty?: boolean
  }
  updatedAt?: string
  scannedAt: string
  screenshot?: string
  preview?: {
    url?: string
    source: 'local' | 'configured' | 'package' | 'github' | 'repository'
    kind?: PreviewKind
    assetUrl?: string
    assetPath?: string
    capturedAt: string
  }
  dev?: { status: 'stopped' | 'starting' | 'running' | 'error'; url?: string; error?: string }
}

export interface ScanProgress {
  phase: string
  detail?: string
  completed?: number
  total?: number
}

export type ScanProgressReporter = (progress: ScanProgress) => void

export interface ScanResult {
  repositories?: GitRepository[]
  rootId?: string
  helperInstanceId?: string
  revision?: number
  rootName: string
  rootPath?: string
  projects: RepoProject[]
  syncedAt: string
  warnings?: string[]
}

export interface Workspace extends ScanResult {
  ignoredProjectIds?: string[]
  mode: 'browser' | 'helper'
  handle?: FileSystemDirectoryHandle
}

/** State of the optional bb plugin integration, read by the helper. */
export interface BbIntegrationStatus {
  bb: {
    /** `not-installed`: no bb CLI launcher; `not-running`: launcher present but no server answers. */
    state: 'not-installed' | 'not-running' | 'running'
    version?: string
    requiredVersion: string
    compatible: boolean
  }
  plugin: {
    /** Whether this checkout includes the plugin source (integrations/bb). */
    available: boolean
    state: 'not-installed' | 'running' | 'disabled' | 'failed' | 'other-source' | 'unknown'
    detail?: string
  }
  mcp: {
    enabled: boolean
    configPath: string
    /** The `bb` client exists in the active policy. */
    client: boolean
    /** Absolute roots shared with the `bb` client. */
    roots: string[]
    /** Which setup grant the `bb` client matches; `custom` after hand edits. */
    access?: 'read' | 'full' | 'custom'
  }
  credential: { present: boolean; path: string }
  ready: boolean
}

export interface BbIntegrationSetupResult {
  status: BbIntegrationStatus
  /** Plain-language record of what setup changed, in order. */
  changes: string[]
}
