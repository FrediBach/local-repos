// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, waitFor } from '@testing-library/react'
import { loadPluginApp, renderSlot } from '@get-bb/plugin-sdk/testing/app'
import { rpcContract, type ProjectView, type ViewResult } from './contract.js'
import { LocalReposTab } from './app.js'

const readAt = new Date().toISOString()
const project: ProjectView = {
  id: 'a1b2c3d4e5f6a7b8c9d0', name: 'app', description: 'Demo app', stack: ['React', 'Vite'], packageManager: 'npm', relativePath: 'app', match: 'exact', scannedAt: readAt,
  git: { branch: 'main', dirty: true, unpushedCommits: 2, hasOrigin: true, originRefsKnown: true, recentCommits: [{ hash: 'abcdef1234', message: 'Add login', author: 'Ada', committedAt: readAt }] },
  dev: { status: 'running', url: 'http://127.0.0.1:5173' },
  reports: [
    { kind: 'audit', availability: 'available', freshness: 'snapshot', completeness: 'complete', measuredAt: readAt, headline: '1 critical', tone: 'danger' },
    { kind: 'outdated', availability: 'missing', freshness: 'unknown', completeness: 'unknown', tone: 'neutral' },
    { kind: 'unused', availability: 'invalidated', freshness: 'changed', completeness: 'unknown', invalidationReason: 'Packages changed.', tone: 'warning' },
    { kind: 'lighthouse', availability: 'unsupported', freshness: 'unknown', completeness: 'unknown', tone: 'neutral' },
  ],
  findings: { total: 7, items: [{ id: 'f1', kind: 'security', title: 'Critical vulnerability', description: 'lodash prototype pollution', priority: 'critical' }] },
  scripts: { total: 1, items: [{ name: 'dev', command: 'vite', category: 'development', commandTruncated: false }] },
}
const helper = { helperInstanceId: 'boot', appVersion: '0.5.0', capabilities: ['read'], supportedChecks: [], contentDisclosure: false, resolvePath: true }

function render(result: ViewResult | undefined, workspace: 'ready' | 'no-workspace' | 'host-unavailable' = 'ready', settings: Record<string, string> = {}) {
  return renderSlot({ component: LocalReposTab }, { threadId: 'thr_1', environment: { id: 'env_1' } } as never, {
    experimental_rpcContract: rpcContract,
    rpc: { projectView: () => ({ workspace, ...(result ? { result } : {}), uiUrl: 'http://127.0.0.1:5180' }), detect: () => ({ visible: true, state: 'online' }), connectionCheck: () => ({ hosts: [] }) },
    settings,
  })
}

afterEach(cleanup)

describe('Local Repos tab', () => {
  it('registers a fixed thread tab and a settings connection check', async () => {
    const app = await loadPluginApp(() => import('./app.js'))
    expect(app.tabs).toMatchObject([{ id: 'local-repos', availability: 'fixed', context: { kind: 'thread' } }])
    expect(app.settingsSections.map(section => section.id)).toEqual(['connection'])
  })

  it('shows project stats without presenting missing or changed reports as clean', async () => {
    const slot = render({ state: 'ready', readAt, helper, project })
    await slot.findByRole('heading', { name: 'app' })
    expect(slot.getByText('Uncommitted changes')).toBeTruthy()
    expect(slot.getByText('2 to push')).toBeTruthy()
    expect(slot.getByText('Add login')).toBeTruthy()
    expect(slot.getByText('Running')).toBeTruthy()
    expect(slot.getByText('1 critical')).toBeTruthy()
    expect(slot.getByText('Not checked yet')).toBeTruthy()
    expect(slot.getByText('Outdated after changes')).toBeTruthy()
    expect(slot.queryByText('Lighthouse')).toBeNull()
    expect(slot.getByText('6 more in Local Repos')).toBeTruthy()
    expect(slot.container.querySelector('.lr-root')?.getAttribute('data-lr-palette')).toBe('local-repos')
  })

  it('opens the project in Local Repos through bb navigation', async () => {
    const slot = render({ state: 'ready', readAt, helper, project })
    fireEvent.click(await slot.findByRole('button', { name: /Open in Local Repos/ }))
    expect(slot.inspection.navigateCalls).toContainEqual({ method: 'openUrl', url: 'http://127.0.0.1:5180/?project=a1b2c3d4e5f6a7b8c9d0' })
  })

  it.each([
    ['helper-offline', /not running/],
    ['mcp-disabled', /Finish setup in Local Repos/],
    ['no-credential', /Credential needed/],
    ['unauthorized', /Credential rejected/],
    ['outside-roots', /not shared with bb/],
    ['not-scanned', /Not scanned yet/],
    ['not-found', /Project not found/],
    ['error', /Could not read/],
  ] as const)('explains the %s state', async (state, title) => {
    const slot = render({ state, readAt, message: 'Details.' })
    expect(await slot.findByRole('heading', { name: title })).toBeTruthy()
  })

  it('explains missing workspaces and unreachable machines', async () => {
    expect(await render(undefined, 'no-workspace').findByText('No local checkout')).toBeTruthy()
    cleanup()
    expect(await render(undefined, 'host-unavailable').findByText('Machine unavailable')).toBeTruthy()
  })

  it('follows the appearance setting', async () => {
    const slot = render({ state: 'ready', readAt, helper, project }, 'ready', { appearance: 'bb' })
    await slot.findByRole('heading', { name: 'app' })
    expect(slot.container.querySelector('.lr-root')?.getAttribute('data-lr-palette')).toBe('bb')
  })

  it('refreshes on demand', async () => {
    const slot = render({ state: 'ready', readAt, helper, project })
    await slot.findByRole('heading', { name: 'app' })
    const before = slot.inspection.rpcCalls.length
    fireEvent.click(slot.getByRole('button', { name: 'Refresh Local Repos data' }))
    await waitFor(() => expect(slot.inspection.rpcCalls.length).toBeGreaterThan(before))
  })
})
