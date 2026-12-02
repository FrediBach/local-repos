// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { readProjectLink, useProjectDeepLink } from './use-project-deep-link'
import type { RepoProject, Workspace } from '@/types'

const id = 'a1b2c3d4e5f6a7b8c9d0'
const project: RepoProject = { id, name: 'App', dirName: 'app', relativePath: 'app', description: '', stack: [], scripts: {}, packageManager: 'npm', scannedAt: '' }
const helper: Workspace = { mode: 'helper', rootPath: '/projects', rootName: 'Projects', syncedAt: '', projects: [project] }
type Props = { ready: boolean; workspace?: Workspace; projects: RepoProject[] }

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/') })

function setup(search: string, initial: Props) {
  window.history.replaceState(null, '', `/${search}#top`)
  const open = vi.fn(), notify = vi.fn()
  const hook = renderHook((props: Props) => useProjectDeepLink({ ...props, open, notify }), { initialProps: initial })
  return { ...hook, open, notify }
}

it('accepts only helper project IDs', () => {
  expect(readProjectLink(`?project=${id}`)).toBe(id)
  expect(readProjectLink('?project=../etc')).toBeUndefined()
  expect(readProjectLink('?project=')).toBeUndefined()
  expect(readProjectLink('?view=grid')).toBeUndefined()
})

it('waits for the workspace, opens the project once and strips only the link parameter', () => {
  const { rerender, open, notify } = setup(`?project=${id}&view=list`, { ready: false, projects: [] })
  expect(open).not.toHaveBeenCalled()
  rerender({ ready: true, workspace: helper, projects: [project] })
  expect(open).toHaveBeenCalledExactlyOnceWith(project)
  expect(notify).not.toHaveBeenCalled()
  expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/?view=list#top')
  rerender({ ready: true, workspace: helper, projects: [{ ...project }] })
  expect(open).toHaveBeenCalledTimes(1)
})

it('explains unknown projects, invalid links and browser workspaces', () => {
  const unknown = setup('?project=ffffffffffffffffffff', { ready: true, workspace: helper, projects: [project] })
  expect(unknown.open).not.toHaveBeenCalled()
  expect(unknown.notify).toHaveBeenCalledWith(expect.stringContaining('not in this workspace'))
  cleanup()
  const browser = setup(`?project=${id}`, { ready: true, workspace: { ...helper, mode: 'browser' }, projects: [project] })
  expect(browser.open).not.toHaveBeenCalled()
  expect(browser.notify).toHaveBeenCalledWith(expect.stringContaining('local helper'))
  cleanup()
  const invalid = setup('?project=nope', { ready: true, workspace: helper, projects: [project] })
  expect(invalid.notify).toHaveBeenCalledWith(expect.stringContaining('not in this workspace'))
  expect(window.location.search).toBe('')
})

it('does nothing without a link', () => {
  const { open, notify } = setup('', { ready: true, workspace: helper, projects: [project] })
  expect(open).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})
