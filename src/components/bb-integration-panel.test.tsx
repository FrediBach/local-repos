// @vitest-environment jsdom
import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BbIntegrationStatus } from '@/types'
import { BbIntegrationPanel, bbSetupSteps } from './bb-integration-panel'

const api = vi.hoisted(() => ({ readBbIntegration: vi.fn(), setupBbIntegration: vi.fn() }))
vi.mock('@/lib/api', () => api)

const root = '/Users/me/projects'
function status(overrides: Partial<BbIntegrationStatus> = {}): BbIntegrationStatus {
  return {
    bb: { state: 'running', version: '0.51.0', requiredVersion: '0.51', compatible: true },
    plugin: { available: true, state: 'not-installed' },
    mcp: { enabled: false, configPath: '~/.config/local-repos/mcp.json', client: false, roots: [] },
    credential: { present: false, path: '~/.config/local-repos/bb-client.json' },
    ready: false,
    ...overrides,
  }
}
const ready = status({ plugin: { available: true, state: 'running' }, mcp: { enabled: true, configPath: '~/.config/local-repos/mcp.json', client: true, roots: [root], access: 'full' }, credential: { present: true, path: '~/.config/local-repos/bb-client.json' }, ready: true })

beforeEach(() => { api.readBbIntegration.mockReset(); api.setupBbIntegration.mockReset() })
afterEach(cleanup)

it('describes what setup will do, is already done, or is blocked', () => {
  expect(bbSetupSteps(status(), root).map(step => step.state)).toEqual(['done', 'todo', 'todo', 'todo'])
  expect(bbSetupSteps(ready, root).every(step => step.state === 'done')).toBe(true)
  // Choosing a different access level than the current grant is still to do.
  expect(bbSetupSteps(ready, root, 'read')[1]).toMatchObject({ state: 'todo', detail: expect.stringContaining('read-only access') })
  // A bb client for another folder does not count as sharing this one.
  expect(bbSetupSteps({ ...ready, mcp: { ...ready.mcp, roots: ['/elsewhere'] } }, root)[1]!.state).toBe('todo')
  expect(bbSetupSteps(status({ bb: { state: 'running', version: '0.50.1', requiredVersion: '0.51', compatible: false } }), root)[0]).toMatchObject({ state: 'blocked', detail: expect.stringContaining('Update bb to 0.51') })
  expect(bbSetupSteps(status({ bb: { state: 'not-installed', requiredVersion: '0.51', compatible: false } }), root)[0]!.state).toBe('blocked')
})

it('runs setup, reports progress and lists what changed', async () => {
  api.readBbIntegration.mockResolvedValue(status())
  let finish!: (value: unknown) => void
  api.setupBbIntegration.mockImplementation((_root: string, _access: string, onProgress: (value: { phase: string }) => void) => {
    onProgress({ phase: 'Installing the plugin in bb' })
    return new Promise(resolve => { finish = resolve })
  })
  const working = vi.fn()
  render(<BbIntegrationPanel rootPath={root} onWorkingChange={working} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Set up bb' }))
  expect(api.setupBbIntegration).toHaveBeenCalledWith(root, 'full', expect.any(Function))
  expect(await screen.findByText('Installing the plugin in bb')).toBeTruthy()
  expect(working).toHaveBeenLastCalledWith(true)
  finish({ status: ready, changes: ['Installed the Local Repos plugin in bb.'] })
  expect(await screen.findByText('bb is ready.')).toBeTruthy()
  expect(screen.getByText('Installed the Local Repos plugin in bb.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Run setup again' })).toBeTruthy()
  expect(working).toHaveBeenLastCalledWith(false)
})

it('blocks setup until bb is compatible and shows helper errors', async () => {
  api.readBbIntegration.mockResolvedValue(status({ bb: { state: 'running', version: '0.50.1', requiredVersion: '0.51', compatible: false } }))
  render(<BbIntegrationPanel rootPath={root} />)
  expect((await screen.findByRole('button', { name: 'Set up bb' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/Settings → Updates/)).toBeTruthy()
  cleanup()
  api.readBbIntegration.mockClear()

  api.readBbIntegration.mockResolvedValue(status())
  api.setupBbIntegration.mockRejectedValue(new Error('bb could not install the plugin.'))
  render(<BbIntegrationPanel rootPath={root} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Set up bb' }))
  expect((await screen.findByRole('alert')).textContent).toBe('bb could not install the plugin.')
  await waitFor(() => expect(api.readBbIntegration).toHaveBeenCalledTimes(2))
})

it('explains that setup needs the local helper', () => {
  render(<BbIntegrationPanel />)
  expect(screen.getByText(/Connect a folder through the local helper/)).toBeTruthy()
  expect(api.readBbIntegration).not.toHaveBeenCalled()
})

it('sends the chosen access level and starts from the current grant', async () => {
  api.readBbIntegration.mockResolvedValue({ ...ready, mcp: { ...ready.mcp, access: 'read' } })
  api.setupBbIntegration.mockResolvedValue({ status: ready, changes: [] })
  render(<BbIntegrationPanel rootPath={root} />)
  expect(((await screen.findByRole('radio', { name: /Read only/ })) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('radio', { name: /Full control/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Set up bb' }))
  await waitFor(() => expect(api.setupBbIntegration).toHaveBeenCalledWith(root, 'full', expect.any(Function)))
})

it('shows the status under StrictMode remounting', async () => {
  api.readBbIntegration.mockResolvedValue(status())
  render(<StrictMode><BbIntegrationPanel rootPath={root} /></StrictMode>)
  expect(await screen.findByRole('list', { name: 'bb setup checklist' })).toBeTruthy()
  expect(screen.queryByText('Checking bb…')).toBeNull()
})
