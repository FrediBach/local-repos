import { describe, expect, it } from 'vitest'
import { experimental_BbHttpError } from '@get-bb/plugin-sdk'
import { createFakePluginHost, makeHostResponse, type ExperimentalFakeHostRpcCall } from '@get-bb/plugin-sdk/testing'
import plugin from './server.js'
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
