import { useEffect, useRef } from 'react'
import type { RepoProject, Workspace } from '@/types'

const HELPER_PROJECT_ID = /^[a-f0-9]{20}$/

/** Read a `?project=<helper project id>` link once, without trusting its value. */
export function readProjectLink(search: string): string | undefined {
  const value = new URLSearchParams(search).get('project')
  return value !== null && HELPER_PROJECT_ID.test(value) ? value : undefined
}

function clearProjectLink() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('project')) return
  url.searchParams.delete('project')
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}

interface Options {
  ready: boolean
  workspace?: Workspace
  projects: RepoProject[]
  open: (project: RepoProject) => void
  notify: (text: string) => void
}

/** Open the project named by an external link (such as the bb plugin) once the cached workspace has loaded. */
export function useProjectDeepLink({ ready, workspace, projects, open, notify }: Options) {
  const pending = useRef<string | null | undefined>(undefined)
  if (pending.current === undefined) pending.current = new URLSearchParams(window.location.search).has('project') ? readProjectLink(window.location.search) ?? '' : null
  useEffect(() => {
    const id = pending.current
    if (id === null || id === undefined || !ready) return
    pending.current = null
    clearProjectLink()
    // Only helper workspaces use path-hash IDs; browser-directory IDs never match an external link.
    const project = id && workspace?.mode === 'helper' ? projects.find(candidate => candidate.id === id) : undefined
    if (project) open(project)
    else notify(workspace?.mode === 'helper' ? 'The linked project is not in this workspace. Rescan the folder that contains it.' : 'Project links need a workspace connected through the local helper.')
  }, [ready, workspace, projects, open, notify])
}
