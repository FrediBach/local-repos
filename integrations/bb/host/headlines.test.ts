import { expect, it } from 'vitest'
import { reportHeadline } from './headlines.js'

it('summarizes reports with Local Repos thresholds', () => {
  expect(reportHeadline({ kind: 'audit', report: { counts: { info: 0, low: 1, moderate: 0, high: 2, critical: 1 } } })).toEqual({ headline: '1 critical · 2 high · 1 low', tone: 'danger' })
  expect(reportHeadline({ kind: 'audit', report: { counts: { info: 3, low: 0, moderate: 0, high: 0, critical: 0 } } })).toEqual({ headline: 'No known vulnerabilities', tone: 'good' })
  expect(reportHeadline({ kind: 'outdated', report: { score: 40, level: 'moderate' }, rows: { total: 3 } })).toEqual({ headline: '3 packages behind · moderate', tone: 'warning' })
  expect(reportHeadline({ kind: 'unused', report: {}, rows: { total: 1 } }).headline).toBe('1 unused dependency')
  expect(reportHeadline({ kind: 'reactDoctor', report: { score: 80.4, label: 'Good' } })).toEqual({ headline: 'Score 80 · Good', tone: 'good' })
  expect(reportHeadline({ kind: 'reactDoctor', report: { score: null, label: 'Unavailable' } })).toEqual({ headline: 'Unavailable', tone: 'neutral' })
  expect(reportHeadline({ kind: 'lighthouse', report: { formFactor: 'mobile', categories: [{ id: 'performance', title: 'Performance', score: 49 }] } })).toEqual({ headline: 'Performance 49 · mobile', tone: 'danger' })
  expect(reportHeadline({ kind: 'storage', report: { totalBytes: 2048, nodeModulesBytes: 1024, hasNodeModules: true } }).headline).toBe('2.0 KiB · node_modules 1.0 KiB')
  expect(reportHeadline({ kind: 'audit' })).toEqual({ tone: 'neutral' })
})
