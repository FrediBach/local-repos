// End-to-end against a real Local Repos helper from this repository. Also the
// drift check for host/mcp-schemas.ts: projectView parses real helper output.
// Skipped when the repository's own dependencies are not installed.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import * as ui from '../ui/schemas.js'
import { callTool, connectionView, disposeSessions, mainCheckout, previewImage, projectView } from './view.js'

const exec = promisify(execFile)
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const available = existsSync(path.join(repoRoot, 'node_modules/express')) && existsSync(path.join(repoRoot, 'server/app.ts'))
const token = 'b'.repeat(48)

async function git(cwd: string, ...args: string[]) {
  await exec('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'init.defaultBranch=main', ...args], { cwd })
}

describe.skipIf(!available)('host view against a real helper', () => {
  let temp: string, root: string, outside: string, app: string, credentialFile: string, helperUrl: string
  let helper: { application: { scan: (directory: string, progress?: unknown, root?: string) => Promise<unknown>; shutdown: () => Promise<void> }; mcp: { current?: { clients: { principal: { discloseContent: boolean } }[] } } }
  let server: Server

  async function start(withMcp: boolean, capabilities = ['read', 'discovery', 'git']) {
    const { createApp } = await import('../../../server/app.js')
    const { loadPolicy } = await import('../../../server/mcp/policy.js')
    let mcpPolicy
    if (withMcp) {
      const policyFile = path.join(temp, 'policy.json')
      await writeFile(policyFile, JSON.stringify({ enabled: true, roots: [root], clients: [{ id: 'bb', token, roots: [root], capabilities }] }), { mode: 0o600 })
      mcpPolicy = await loadPolicy(policyFile)
    }
    helper = createApp({ mcpPolicy }) as unknown as typeof helper
    server = await new Promise<Server>((resolve, reject) => { const value = (helper as unknown as { app: { listen: (port: number, host: string, cb: (error?: Error) => void) => Server } }).app.listen(0, '127.0.0.1', error => error ? reject(error) : resolve(value)) })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No address')
    helperUrl = `http://127.0.0.1:${address.port}`
    await writeFile(credentialFile, JSON.stringify({ url: `${helperUrl}/mcp`, token }), { mode: 0o600 })
  }
  async function stop() {
    disposeSessions()
    await helper?.application.shutdown()
    await new Promise<void>(resolve => server ? server.close(() => resolve()) : resolve())
  }

  beforeAll(async () => {
    temp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'lr-bb-view-')))
    root = path.join(temp, 'projects'); outside = path.join(temp, 'bb-worktrees')
    app = path.join(root, 'app')
    await mkdir(path.join(app, 'src'), { recursive: true }); await mkdir(outside)
    await writeFile(path.join(app, 'package.json'), JSON.stringify({ name: 'app', version: '1.2.3', description: 'Demo app', scripts: { dev: 'vite', test: 'vitest run' }, dependencies: { react: '^19.0.0' } }))
    await writeFile(path.join(app, 'README.md'), '# App\n')
    await git(app, 'init'); await git(app, 'add', '.'); await git(app, 'commit', '-m', 'Initial commit')
    await git(app, 'worktree', 'add', '-b', 'feature', path.join(outside, 'app-feature'))
    credentialFile = path.join(temp, 'client.json')
  })
  afterAll(async () => { await rm(temp, { recursive: true, force: true }) })
  afterEach(stop)

  it('reports an offline helper and a helper without MCP', async () => {
    expect((await projectView('http://127.0.0.1:9', credentialFile, app)).state).toBe('helper-offline')
    await start(false)
    expect((await projectView(helperUrl, credentialFile, app)).state).toBe('mcp-disabled')
  })

  it('distinguishes credential problems', async () => {
    await start(true)
    await chmod(credentialFile, 0o644)
    expect(await projectView(helperUrl, credentialFile, app)).toMatchObject({ state: 'no-credential', message: expect.stringContaining('chmod 600') })
    await writeFile(credentialFile, JSON.stringify({ url: `${helperUrl}/mcp`, token: 'c'.repeat(48) }), { mode: 0o600 })
    await chmod(credentialFile, 0o600)
    expect((await projectView(helperUrl, credentialFile, app)).state).toBe('unauthorized')
    await writeFile(credentialFile, JSON.stringify({ url: 'http://127.0.0.1:1/mcp', token }), { mode: 0o600 })
    expect(await projectView(helperUrl, credentialFile, app)).toMatchObject({ state: 'no-credential', message: expect.stringContaining('points at') })
  })

  it('resolves exact, nested and worktree paths after a scan, with honest report states', async () => {
    await start(true)
    expect((await projectView(helperUrl, credentialFile, app)).state).toBe('not-scanned')
    expect((await projectView(helperUrl, credentialFile, temp)).state).toBe('outside-roots')
    await helper.application.scan(root, () => {}, root)

    const exact = await projectView(helperUrl, credentialFile, app)
    expect(exact.state).toBe('ready')
    expect(exact.helper).toMatchObject({ resolvePath: true, capabilities: ['read', 'discovery', 'git'], supportedChecks: [] })
    expect(exact.project).toMatchObject({ name: 'app', version: '1.2.3', match: 'exact', relativePath: 'app', git: { branch: 'main', recentCommits: [{ message: 'Initial commit', author: 'Test' }] }, dev: { status: 'stopped' } })
    expect(exact.project!.scripts!.items.map(script => script.name).sort()).toEqual(['dev', 'test'])
    // Nothing has been checked: every report must read as missing, never as clean.
    expect(exact.project!.reports.filter(row => row.availability !== 'unsupported').every(row => row.availability === 'missing' && !row.headline)).toBe(true)

    expect((await projectView(helperUrl, credentialFile, path.join(app, 'src'))).project).toMatchObject({ match: 'inside', id: exact.project!.id })
    const worktree = await projectView(helperUrl, credentialFile, path.join(outside, 'app-feature'))
    expect(worktree.project).toMatchObject({ match: 'main-checkout', id: exact.project!.id })
    expect((await connectionView(helperUrl, credentialFile)).state).toBe('ready')
  })

  it('omits Git reads without the git grant', async () => {
    await start(true, ['read'])
    await helper.application.scan(root, () => {}, root)
    const view = await projectView(helperUrl, credentialFile, app)
    expect(view.state).toBe('ready')
    expect(view.project!.git?.recentCommits ?? []).toEqual([])
    expect(view.project!.git?.unpushedCommits).toBeUndefined()
  })

  it('runs operations with full grants and refuses what the grant leaves out', async () => {
    await start(true, ['read', 'discovery', 'git', 'analysis', 'network', 'project-execution', 'preview', 'development', 'maintenance'])
    await helper.application.scan(root, () => {}, root)
    const before = await projectView(helperUrl, credentialFile, app)
    const projectId = before.project!.id
    expect(before.helper!.tools).toEqual(expect.arrayContaining(['run_check', 'check_remote_activity', 'start_dev_server', 'prepare_package_update', 'get_remote_activity']))
    // Applying needs an explicit maintenance automation grant.
    expect(before.helper!.tools).not.toContain('apply_package_update')
    expect(before.project!.remoteActivity).toMatchObject({ available: false })

    const started = await callTool(helperUrl, credentialFile, 'run_check', { projectId, check: 'storage', requestId: 'bb-test-storage' })
    expect(started).toMatchObject({ ok: true, data: { state: expect.stringMatching(/queued|running|succeeded/) } })
    const operationId = (started as { data: { operationId: string } }).data.operationId
    let finished: { state?: string; finishedAt?: string } = {}
    for (let attempt = 0; attempt < 100 && !finished.finishedAt; attempt++) {
      const polled = await callTool(helperUrl, credentialFile, 'get_operation', { operationId })
      finished = (polled as { data: typeof finished }).data
      if (!finished.finishedAt) await new Promise(resolve => setTimeout(resolve, 50))
    }
    expect(finished.state).toBe('succeeded')
    const after = await projectView(helperUrl, credentialFile, app)
    expect(after.project!.reports.find(row => row.kind === 'storage')).toMatchObject({ availability: 'available', headline: expect.any(String) })

    expect(await callTool(helperUrl, credentialFile, 'apply_package_update', { planId: 'plan_00000000-0000-0000-0000-000000000000', requestId: 'x' })).toMatchObject({ ok: false })
    expect(await callTool(helperUrl, credentialFile, 'scan_root' as never, {})).toMatchObject({ ok: false, code: 'TOOL_NOT_ALLOWED' })
    expect(await previewImage(helperUrl, credentialFile, projectId)).toEqual({})
  })

  it('returns code metrics, documents and history the panel can parse', async () => {
    await mkdir(path.join(app, 'docs'), { recursive: true })
    await writeFile(path.join(app, 'docs', 'guide.md'), '# Guide\n')
    await writeFile(path.join(app, 'src', 'index.ts'), 'export const value = 1\n'.repeat(10))
    await start(true, ['read', 'git'])
    // Content reads need disclosure; turn it on for this client only.
    helper.mcp.current!.clients[0]!.principal.discloseContent = true
    await helper.application.scan(root, () => {}, root)
    const projectId = (await projectView(helperUrl, credentialFile, app)).project!.id
    const read = async (name: Parameters<typeof callTool>[2], args: Record<string, unknown>) => {
      const outcome = await callTool(helperUrl, credentialFile, name, { projectId, ...args })
      if (!outcome.ok) throw new Error(`${name}: ${outcome.message}`)
      return outcome.data
    }
    expect(ui.codeMetrics.parse(await read('get_code_metrics', {}))).toMatchObject({ available: true, totalLines: expect.any(Number) })
    expect(ui.documents.parse(await read('list_documents', {})).files).toEqual([expect.objectContaining({ path: 'docs/guide.md', available: true })])
    expect(ui.documentChunk.parse(await read('read_document', { path: 'docs/guide.md' })).text).toBe('# Guide\n')
    expect(ui.commitHistory.parse(await read('get_git_history', { section: 'commits' })).rows.items[0]).toMatchObject({ message: 'Initial commit' })
    expect(ui.authorHistory.parse(await read('get_git_history', { section: 'authors' })).rows.items).toEqual([expect.objectContaining({ name: 'Test' })])
    expect(ui.activityHistory.parse(await read('get_git_history', { section: 'activity' })).rows.items.length).toBeGreaterThan(0)
    expect(ui.branchHistory.parse(await read('get_git_history', { section: 'branches' })).rows.items.map(branch => branch.name)).toEqual(expect.arrayContaining(['main', 'feature']))
  })

  it('finds the main checkout of a linked worktree only', async () => {
    expect(await mainCheckout(path.join(outside, 'app-feature'))).toBe(app)
    expect(await mainCheckout(app)).toBeUndefined()
    expect(await mainCheckout(temp)).toBeUndefined()
  })
})
