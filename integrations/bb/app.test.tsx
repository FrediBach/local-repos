// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, waitFor } from '@testing-library/react'
import { loadPluginApp, renderSlot } from '@get-bb/plugin-sdk/testing/app'
import { rpcContract, type ProjectView, type ReportKind, type ViewResult } from './contract.js'
import { LocalReposTab, scriptArgv } from './app.js'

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
const helper = { helperInstanceId: 'boot', appVersion: '0.5.0', capabilities: ['read'], supportedChecks: [] as ReportKind[], contentDisclosure: false, resolvePath: true, tools: [] as string[] }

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

const full = { ...helper, capabilities: ['read', 'git', 'analysis', 'network', 'maintenance', 'development'], supportedChecks: ['audit', 'storage'] as ReportKind[], tools: ['run_check', 'start_dev_server', 'stop_dev_server', 'prepare_package_update', 'apply_package_update', 'prepare_vulnerability_fix', 'get_report', 'get_operation'] }
const operation = (state: 'running' | 'succeeded' | 'failed', extra: object = {}) => ({ operationId: 'op_00000000-0000-0000-0000-000000000001', kind: 'check', state, cancelRequested: false, resultAvailable: state !== 'running', ...(state === 'running' ? { progress: { phase: 'Auditing packages' } } : { finishedAt: readAt }), ...extra })

function renderActions(rpc: Record<string, (input: any) => unknown>, view: ProjectView = project) {
  return renderSlot({ component: LocalReposTab }, { threadId: 'thr_1', environment: { id: 'env_1' } } as never, {
    experimental_rpcContract: rpcContract,
    context: { threadId: 'thr_1' },
    rpc: { projectView: () => ({ workspace: 'ready', result: { state: 'ready', readAt, helper: full, project: view }, uiUrl: 'http://127.0.0.1:5180' }), detect: () => ({ visible: true, state: 'online' }), connectionCheck: () => ({ hosts: [] }), ...rpc } as never,
    sdk: { terminals: { create: async () => ({ id: 'term_1' }) } } as never,
  })
}

describe('Local Repos actions', () => {
  it('hides every action without grants', async () => {
    const slot = render({ state: 'ready', readAt, helper, project })
    await slot.findByRole('heading', { name: 'app' })
    expect(slot.queryByRole('button', { name: /Run Vulnerabilities/ })).toBeNull()
    expect(slot.queryByRole('button', { name: 'Start' })).toBeNull()
    expect(slot.queryByRole('region', { name: 'Maintenance' })).toBeNull()
  })

  it('runs a check, shows progress and refreshes when it finishes', async () => {
    let polls = 0
    const act = vi.fn(() => ({ ok: true, data: operation('running') }))
    const slot = renderActions({ act, operation: () => ({ ok: true, operation: ++polls < 2 ? operation('running') : operation('succeeded') }) })
    fireEvent.click(await slot.findByRole('button', { name: 'Run Vulnerabilities' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ environmentId: 'env_1', projectId: project.id, action: { type: 'check', check: 'audit' } }))
    expect(await slot.findByText('Running vulnerabilities')).toBeTruthy()
    expect(await slot.findByText(/Auditing packages/, {}, { timeout: 3000 })).toBeTruthy()
    // Other actions wait for the running operation.
    expect((slot.getByRole('button', { name: 'Patch updates' }) as HTMLButtonElement).disabled).toBe(true)
    expect(await slot.findByText('Running vulnerabilities finished.', {}, { timeout: 4000 })).toBeTruthy()
    expect(slot.inspection.rpcCalls.filter(call => call.method === 'projectView').length).toBeGreaterThan(1)
  })

  it('reviews a maintenance plan before applying it', async () => {
    const plan = { planId: 'plan_00000000-0000-0000-0000-000000000002', helperInstanceId: 'boot', kind: 'package-update', projectId: project.id, affectedProjectIds: [project.id], createdAt: readAt, expiresAt: new Date(Date.now() + 600_000).toISOString(), level: 'patch', targets: [{ name: 'vite', from: '7.0.0', to: '7.0.4', kind: 'devDependencies' }], skipped: [], files: [], preconditions: 'Manifest unchanged.', impact: 'Updates 1 package.', lifecycleScripts: false, approval: 'local-scoped-automation-required' }
    const act = vi.fn(() => ({ ok: true, data: operation('running') }))
    const slot = renderActions({ act, operation: () => ({ ok: true, operation: operation('succeeded'), rows: { items: [{ kind: 'maintenance-plan', plan }] } }) })
    fireEvent.click(await slot.findByRole('button', { name: 'Patch updates' }))
    const review = await slot.findByRole('region', { name: 'Review changes' }, { timeout: 3000 })
    expect(review.textContent).toContain('vite')
    expect(review.textContent).toContain('7.0.0 → 7.0.4')
    expect(review.textContent).toContain('expires in 10 min')
    fireEvent.click(slot.getByRole('button', { name: 'Apply changes' }))
    await waitFor(() => expect(act).toHaveBeenLastCalledWith({ environmentId: 'env_1', projectId: project.id, action: { type: 'apply', kind: 'package-update', planId: plan.planId } }))
  })

  it('shows refusals from Local Repos', async () => {
    const slot = renderActions({ act: () => ({ ok: false, code: 'PROJECT_BUSY', message: 'busy' }) })
    fireEvent.click(await slot.findByRole('button', { name: 'Start' }).catch(() => slot.findByRole('button', { name: 'Run Vulnerabilities' })))
    expect((await slot.findByRole('alert')).textContent).toMatch(/still running another operation/)
  })

  it('loads report details and prepares a vulnerability fix from a row', async () => {
    const act = vi.fn(() => ({ ok: true, data: operation('running') }))
    const read = vi.fn(() => ({ ok: true, data: { kind: 'audit', availability: 'available', rows: { items: [{ name: 'lodash', severity: 'critical', title: 'Prototype pollution', range: '<4.17.21', fixAvailable: true }], nextCursor: null, total: 3 } } }))
    const slot = renderActions({ act, read, operation: () => ({ ok: true, operation: operation('running') }) })
    await slot.findByRole('heading', { name: 'app' })
    const summary = slot.container.querySelector('.lr-details > summary') as HTMLElement
    const details = summary.parentElement as HTMLDetailsElement
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(await slot.findByText('Prototype pollution', { exact: false })).toBeTruthy()
    await waitFor(() => expect(read).toHaveBeenCalledWith({ environmentId: 'env_1', projectId: project.id, read: { type: 'report', kind: 'audit' } }))
    expect(slot.getByText('2 more in Local Repos')).toBeTruthy()
    fireEvent.click(slot.getByRole('button', { name: 'Prepare a fix for lodash' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ environmentId: 'env_1', projectId: project.id, action: { type: 'prepare', kind: 'vulnerability-fix', finding: { name: 'lodash', title: 'Prototype pollution', range: '<4.17.21' } } }))
  })

  it('runs scripts in a bb terminal without a shell and asks the agent', async () => {
    const slot = renderActions({})
    fireEvent.click(await slot.findByRole('button', { name: 'Run dev in a terminal' }))
    await waitFor(() => expect(slot.inspection.sdkCalls).toContainEqual(expect.objectContaining({ method: 'terminals.create', args: [expect.objectContaining({ scope: { kind: 'environment', environmentId: 'env_1' }, start: { mode: 'argv', argv: ['npm', 'run', 'dev'] } })] })))
    expect(scriptArgv('pnpm', 'test:e2e')).toEqual(['pnpm', 'run', 'test:e2e'])
    expect(scriptArgv('cargo', 'build')).toEqual(['npm', 'run', 'build'])
    fireEvent.click(slot.getByRole('button', { name: 'Ask the agent about Critical vulnerability' }))
    await waitFor(() => expect(slot.inspection.composer.text).toContain('Critical vulnerability'))
  })
})

describe('Local Repos project details', () => {
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10)
  const reads = (request: { read: { type: string; section?: string; cursor?: string } }) => {
    const { read } = request
    if (read.type === 'code-metrics') return { ok: true, data: { available: true, totalLines: 1200, totalFiles: 30, partial: false, warnings: [], fileStatistics: { average: 40, median: 25, max: 600 }, languages: [{ name: 'TypeScript', lines: 1000, files: 20 }, { name: 'CSS', lines: 200, files: 10 }], largestFiles: [{ path: 'src/big.ts', language: 'TypeScript', lines: 600 }] } }
    if (read.type === 'documents') return { ok: true, data: { files: [{ path: 'docs/intro.md', available: true, bytes: 20 }, { path: 'docs/huge.md', available: false, unavailable: 'Larger than 128 KiB.' }], warnings: [] } }
    if (read.type === 'history' && read.section === 'activity') return { ok: true, data: { rows: read.cursor ? { items: [{ date: day(2), count: 3 }], nextCursor: null, total: 2 } : { items: [{ date: day(0), count: 2 }], nextCursor: 'next', total: 2 } } }
    if (read.type === 'history' && read.section === 'commits') return { ok: true, data: { available: true, shallow: false, rows: read.cursor ? { items: [{ hash: 'b'.repeat(40), author: 'Ada', email: 'a@x', committedAt: readAt, message: 'Second page' }], nextCursor: null, total: 2 } : { items: [{ hash: 'a'.repeat(40), author: 'Ada', email: 'a@x', committedAt: readAt, message: 'First page' }], nextCursor: 'c2', total: 2 } } }
    return { ok: false, code: 'UNEXPECTED', message: read.type }
  }
  const detailed: ProjectView = { ...project, author: 'Ada', license: 'MIT', homepage: 'https://example.com', aiInstructionFiles: ['AGENTS.md'], relatedCount: 2, worktrees: [{ projectId: project.id, role: 'main', branch: 'main', dirty: true }, { projectId: 'f'.repeat(20), role: 'linked', branch: 'feature', dirty: false }] }
  const withTools = (tools: string[]) => renderSlot({ component: LocalReposTab }, { threadId: 'thr_1', environment: { id: 'env_1' } } as never, {
    experimental_rpcContract: rpcContract,
    rpc: { projectView: () => ({ workspace: 'ready', result: { state: 'ready', readAt, helper: { ...helper, tools }, project: detailed }, uiUrl: 'http://127.0.0.1:5180' }), detect: () => ({ visible: true, state: 'online' }), connectionCheck: () => ({ hosts: [] }), read: reads } as never,
  })

  it('shows metadata, worktrees, code metrics and documentation', async () => {
    const slot = withTools(['get_code_metrics', 'list_documents', 'get_git_history'])
    await slot.findByRole('heading', { name: 'app' })
    expect(slot.getByText('MIT')).toBeTruthy()
    expect(slot.getByText('by Ada')).toBeTruthy()
    expect(slot.getByText('2 related packages')).toBeTruthy()
    // The workspace is the project, so files open in bb.
    expect(slot.getByText('AGENTS.md').closest('a')).toBeTruthy()
    const worktrees = slot.getByRole('region', { name: 'Worktrees' })
    expect(worktrees.textContent).toContain('feature')
    expect(worktrees.textContent).toContain('This project')
    const code = await slot.findByRole('region', { name: 'Code' })
    expect(code.textContent).toContain('1,200')
    expect(code.textContent).toContain('83% · 1,000')
    const docs = await slot.findByRole('region', { name: 'Documentation' })
    expect(docs.textContent).toContain('Larger than 128 KiB.')
    expect((await slot.findByRole('img', { name: /Commit activity: 5 commits/ }))).toBeTruthy()
  })

  it('pages through commits', async () => {
    const slot = withTools(['get_git_history'])
    await slot.findByRole('heading', { name: 'app' })
    const summary = [...slot.container.querySelectorAll('.lr-details > summary')].find(node => node.textContent === 'All commits') as HTMLElement
    const details = summary.parentElement as HTMLDetailsElement
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(await slot.findByText('First page')).toBeTruthy()
    fireEvent.click(slot.getByRole('button', { name: 'Load more' }))
    expect(await slot.findByText('Second page')).toBeTruthy()
    expect(slot.queryByRole('button', { name: 'Load more' })).toBeNull()
    expect(slot.getByText('2 of 2')).toBeTruthy()
  })

  it('hides sections the grant does not cover', async () => {
    const slot = withTools([])
    await slot.findByRole('heading', { name: 'app' })
    expect(slot.queryByRole('region', { name: 'Code' })).toBeNull()
    expect(slot.queryByRole('region', { name: 'Documentation' })).toBeNull()
    expect(slot.queryByRole('img', { name: /Commit activity/ })).toBeNull()
  })
})
