import type { ReportKind, ReportRow } from '../contract.js'

export const REPORT_LABELS: Record<ReportKind, string> = {
  audit: 'Vulnerabilities',
  outdated: 'Outdated packages',
  unused: 'Unused packages',
  reactDoctor: 'React Doctor',
  lighthouse: 'Lighthouse',
  storage: 'Disk usage',
}

/** Compact relative time such as "5 min ago" or "3 days ago"; falls back to the date. */
export function relativeTime(value: string | undefined, now = Date.now()): string | undefined {
  if (!value) return undefined
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return undefined
  const seconds = Math.round((now - time) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return new Date(time).toLocaleDateString()
}

/** Never present missing or changed data as a clean result. */
export function reportStatus(row: ReportRow): { label: string; tone: ReportRow['tone'] | 'info' } {
  if (row.lastAttempt?.status === 'running') return { label: 'Running…', tone: 'info' }
  if (row.availability === 'unsupported') return { label: 'Not applicable', tone: 'neutral' }
  if (row.availability === 'missing') return { label: row.lastAttempt?.status === 'failed' ? 'Last check failed' : 'Not checked yet', tone: row.lastAttempt?.status === 'failed' ? 'warning' : 'neutral' }
  if (row.availability === 'invalidated') return { label: 'Outdated after changes', tone: 'warning' }
  const label = row.headline ?? 'Available'
  return { label: row.completeness === 'partial' ? `${label} (partial)` : label, tone: row.tone }
}
