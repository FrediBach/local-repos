import type { z } from 'zod'
import type { ReportRow } from '../contract.js'
import type { reportView } from './mcp-schemas.js'

type Headline = Pick<ReportRow, 'headline' | 'tone'>

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4)
  return `${(bytes / 1024 ** index).toFixed(1)} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][index]}`
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** Summarize an available report the way Local Repos' compact badges do. Thresholds match src/lib. */
export function reportHeadline(view: z.infer<typeof reportView>): Headline {
  switch (view.kind) {
    case 'storage': {
      if (!view.report) return { tone: 'neutral' }
      const modules = view.report.hasNodeModules ? ` · node_modules ${formatBytes(view.report.nodeModulesBytes)}` : ''
      return { headline: `${formatBytes(view.report.totalBytes)}${modules}`, tone: 'neutral' }
    }
    case 'audit': {
      if (!view.report) return { tone: 'neutral' }
      const { critical, high, moderate, low } = view.report.counts
      const parts = [[critical, 'critical'], [high, 'high'], [moderate, 'moderate'], [low, 'low']].filter(([count]) => (count as number) > 0).map(([count, label]) => `${count} ${label}`)
      return { headline: parts.length ? parts.join(' · ') : 'No known vulnerabilities', tone: critical || high ? 'danger' : moderate ? 'warning' : 'good' }
    }
    case 'outdated': {
      if (!view.report) return { tone: 'neutral' }
      const { level } = view.report
      const tone = level === 'current' ? 'good' : level === 'low' ? 'neutral' : level === 'moderate' ? 'warning' : 'danger'
      return { headline: view.rows.total ? `${plural(view.rows.total, 'package')} behind · ${level}` : 'Up to date', tone }
    }
    case 'unused':
      if (!view.report) return { tone: 'neutral' }
      return { headline: view.rows.total ? `${view.rows.total} unused ${view.rows.total === 1 ? 'dependency' : 'dependencies'}` : 'Nothing unused', tone: view.rows.total ? 'warning' : 'good' }
    case 'reactDoctor': {
      const score = view.report?.score
      if (score === undefined || score === null) return { headline: view.report?.label, tone: 'neutral' }
      return { headline: `Score ${Math.round(score)} · ${view.report!.label}`, tone: score >= 75 ? 'good' : score >= 50 ? 'warning' : 'danger' }
    }
    case 'lighthouse': {
      const performance = view.report?.categories.find(category => category.id === 'performance')?.score
      if (performance === undefined || performance === null) return { tone: 'neutral' }
      return { headline: `Performance ${Math.round(performance)} · ${view.report!.formFactor}`, tone: performance >= 90 ? 'good' : performance >= 50 ? 'warning' : 'danger' }
    }
  }
}
