import { describe, expect, it } from 'vitest'
import { experimental_BbHttpError } from '@get-bb/plugin-sdk'
import { createFakePluginHost, makeHostResponse, type ExperimentalFakeHostRpcCall } from '@get-bb/plugin-sdk/testing'
import plugin, { actionCall, readCall } from './server.js'
import type { ViewResult } from './contract.js'

const readAt = '2026-12-02T10:00:00.000Z'
const environments: Record<string, { hostId: string; path: string | null }> = {
  env_local: { hostId: 'host_a', path: '/work/app' },
  env_empty: { hostId: 'host_a', path: null },
  env_remote: { hostId: 'host_b', path: '/srv/app' },
}

async function setup(callHost: (call: ExperimentalFakeHostRpcCall) => unknown, settings: Record<string, string | boolean> = {}) {
  const host = createFakePluginHost({
    pluginId: 'local-repos',
    settings,
    sdk: {
      environments: {
        get: async ({ environmentId }: { environmentId: string }) => {
          const env = environments[environmentId]
          if (!env) throw new experimental_BbHttpError({ status: 404, code: 'environment_not_found', message: 'not found', body: null })
          return env
        },
      },
      hosts: { list: async () => [makeHostResponse({ id: 'host_a', name: 'Laptop', status: 'connected' }), makeHostResponse({ id: 'host_b', name: 'Server', status: 'disconnected' })] },
    } as never,
    experimental_callHostRpc: callHost,
  })
  await plugin(host.bb)
  return host
}

describe('server entry', () => {
  it('passes the environment path to the host that owns it, with settings', async () => {
    const ready: ViewResult = { state: 'ready', readAt }
    const host = await setup(() => ready, { credentialFile: '/keys/client.json' })
    expect(await host.harness.behavior.callRpc('projectView', { environmentId: 'env_remote' })).toEqual({ workspace: 'ready', result: ready, uiUrl: 'http://127.0.0.1:5180' })
    expect(host.harness.inspection.experimental_hostRpcCalls).toMatchObject([{ method: 'projectView', hostId: 'host_b', input: { path: '/srv/app', helperUrl: 'http://127.0.0.1:4318', credentialFile: '/keys/client.json' } }])
  })

  it('reports missing workspaces and unreachable machines instead of throwing', async () => {
    const host = await setup(() => { throw new Error('daemon offline') })
    expect(await host.harness.behavior.callRpc('projectView', { environmentId: 'env_empty' })).toMatchObject({ workspace: 'no-workspace' })
    expect(await host.harness.behavior.callRpc('projectView', { environmentId: 'env_missing' })).toMatchObject({ workspace: 'no-workspace' })
    expect(await host.harness.behavior.callRpc('projectView', { environmentId: 'env_local' })).toMatchObject({ workspace: 'host-unavailable' })
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_local' })).toEqual({ visible: false, state: 'host-unavailable' })
  })

  it('shows the tab only when a helper answers, caching detection per machine', async () => {
    let state = 'helper-offline'
    const host = await setup(() => ({ state }))
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_local' })).toEqual({ visible: false, state: 'helper-offline' })
    state = 'online'
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_local' })).toEqual({ visible: false, state: 'helper-offline' })
    expect(host.harness.inspection.experimental_hostRpcCalls.filter(call => call.method === 'detect')).toHaveLength(1)
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_remote' })).toEqual({ visible: true, state: 'online' })
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_empty' })).toEqual({ visible: false, state: 'no-workspace' })
  })

  it('honors "Always show the tab"', async () => {
    const host = await setup(() => ({ state: 'helper-offline' }), { alwaysShowTab: true })
    expect(await host.harness.behavior.callRpc('detect', { environmentId: 'env_local' })).toEqual({ visible: true, state: 'helper-offline' })
  })

  it('checks every connected machine and marks offline ones', async () => {
    const host = await setup(() => ({ state: 'ready', readAt }))
    expect(await host.harness.behavior.callRpc('connectionCheck', null)).toEqual({ hosts: [
      { hostId: 'host_a', name: 'Laptop', online: true, result: { state: 'ready', readAt } },
      { hostId: 'host_b', name: 'Server', online: false },
    ] })
  })

  it('rejects non-loopback helper URLs in settings', async () => {
    const host = await setup(() => ({ state: 'online' }))
    await expect(host.harness.behavior.setSettings({ helperUrl: 'http://10.0.0.5:4318' })).rejects.toThrow(/loopback/)
  })
})

describe('panel actions', () => {
  const projectId = 'a1b2c3d4e5f6a7b8c9d0'
  const planId = 'plan_00000000-0000-0000-0000-000000000002'

  it('maps each panel intent to exactly one MCP tool with a fresh request ID', () => {
    const [name, args] = actionCall(projectId, { type: 'check', check: 'audit' })
    expect([name, args]).toEqual(['run_check', { projectId, check: 'audit', requestId: expect.stringMatching(/^bb-/) }])
    expect(actionCall(projectId, { type: 'check', check: 'audit' })[1].requestId).not.toBe(args.requestId)
    expect(actionCall(projectId, { type: 'check', check: 'remoteActivity' })[0]).toBe('check_remote_activity')
    expect(actionCall(projectId, { type: 'dev-stop', processGeneration: 'proc_00000000-0000-0000-0000-000000000003' })).toEqual(['stop_dev_server', expect.objectContaining({ processGeneration: 'proc_00000000-0000-0000-0000-000000000003' })])
    expect(actionCall(projectId, { type: 'prepare', kind: 'package-update', level: 'minor' })).toEqual(['prepare_package_update', expect.objectContaining({ level: 'minor' })])
    expect(actionCall(projectId, { type: 'apply', kind: 'dependency-cleanup', planId })).toEqual(['delete_node_modules', { planId, requestId: expect.any(String), confirm: true }])
    expect(actionCall(projectId, { type: 'apply', kind: 'vulnerability-fix', planId })[0]).toBe('apply_vulnerability_fix')
    expect(readCall(projectId, { type: 'report', kind: 'storage' })).toEqual(['get_report', { projectId, kind: 'storage' }])
    expect(readCall(projectId, { type: 'document', path: 'docs/a.md', cursor: 'c' })).toEqual(['read_document', { projectId, path: 'docs/a.md', cursor: 'c' }])
    expect(readCall(projectId, { type: 'code-metrics' })).toEqual(['get_code_metrics', { projectId }])
    expect(readCall(projectId, { type: 'history', section: 'activity' })).toEqual(['get_git_history', { projectId, section: 'activity' }])
    expect(readCall(projectId, { type: 'report', kind: 'audit', cursor: 'c1' })).toEqual(['get_report', { projectId, kind: 'audit', limit: 25, cursor: 'c1' }])
  })

  it('rejects malformed intents at the RPC boundary', async () => {
    const host = await setup(() => ({ ok: true, data: null }))
    await expect(host.harness.behavior.callRpc('act', { environmentId: 'env_local', projectId, action: { type: 'shell', command: 'rm -rf /' } })).rejects.toThrow()
    await expect(host.harness.behavior.callRpc('act', { environmentId: 'env_local', projectId: '../x', action: { type: 'dev-start' } })).rejects.toThrow()
    expect(host.harness.inspection.experimental_hostRpcCalls).toEqual([])
  })

  it('starts operations on the owning machine and returns results once finished', async () => {
    const op = { operationId: 'op_00000000-0000-0000-0000-000000000001', state: 'succeeded', finishedAt: readAt, resultAvailable: true }
    const host = await setup(call => {
      const { name } = call.input as { name: string }
      if (name === 'run_check' || name === 'get_operation' || name === 'cancel_operation') return { ok: true, data: op }
      if (name === 'get_operation_result') return { ok: true, data: { operation: op, rows: { items: [{ kind: 'check' }] } } }
      return { ok: false, code: 'UNEXPECTED', message: name }
    })
    expect(await host.harness.behavior.callRpc('act', { environmentId: 'env_remote', projectId, action: { type: 'check', check: 'storage' } })).toEqual({ ok: true, data: op })
    expect(host.harness.inspection.experimental_hostRpcCalls[0]).toMatchObject({ method: 'tool', hostId: 'host_b', input: { name: 'run_check', args: { projectId, check: 'storage' } } })
    expect(await host.harness.behavior.callRpc('operation', { environmentId: 'env_remote', operationId: op.operationId })).toEqual({ ok: true, operation: op, rows: { items: [{ kind: 'check' }] } })
    await host.harness.behavior.callRpc('operation', { environmentId: 'env_remote', operationId: op.operationId, cancel: true })
    expect(host.harness.inspection.experimental_hostRpcCalls.map(call => (call.input as { name: string }).name)).toEqual(['run_check', 'get_operation', 'get_operation_result', 'cancel_operation', 'get_operation_result'])
  })

  it('reports unreachable machines and missing workspaces as refusals', async () => {
    const host = await setup(() => { throw new Error('offline') })
    expect(await host.harness.behavior.callRpc('read', { environmentId: 'env_local', projectId, read: { type: 'readme' } })).toEqual({ ok: false, code: 'HOST_UNAVAILABLE', message: expect.any(String) })
    expect(await host.harness.behavior.callRpc('act', { environmentId: 'env_empty', projectId, action: { type: 'dev-start' } })).toMatchObject({ ok: false, code: 'NO_WORKSPACE' })
    expect(await host.harness.behavior.callRpc('preview', { environmentId: 'env_local', projectId })).toEqual({})
  })
})
