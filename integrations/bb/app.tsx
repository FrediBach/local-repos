import { useCallback, useEffect, type ReactNode } from 'react'
import {
  definePluginApp,
  experimental_showErrorToast,
  experimental_useActiveComposer,
  experimental_useCodeTheme,
  experimental_useRpcQuery,
  useBbNavigate,
  useSdk,
  useSettings,
  type ExperimentalThreadTabProps,
} from '@get-bb/plugin-sdk/app'
import { rpcContract } from './contract.js'
import { PanelProvider, usePanelController } from './ui/controller.js'
import { Panel, StateNotice } from './ui/panel.js'
import './ui/tokens.css'
import './app.css'

const REFRESH_MS = 20_000

/** Scope the Local Repos look to plugin UI and follow bb's light/dark mode. */
export function LocalReposRoot({ children, label, scroll = false }: { children: ReactNode; label: string; scroll?: boolean }) {
  const { values } = useSettings()
  const { mode } = experimental_useCodeTheme()
  const palette = values?.appearance === 'bb' ? 'bb' : 'local-repos'
  return <div className={scroll ? 'lr-root lr-scroll' : 'lr-root'} data-lr-palette={palette} data-lr-mode={mode} aria-label={label}>{children}</div>
}

/** Refetch while the tab is visible, and right after the window regains focus. */
function useLiveRefresh(refetch: () => Promise<void>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const tick = () => { if (document.visibilityState === 'visible') void refetch() }
    const timer = window.setInterval(tick, REFRESH_MS)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [refetch, enabled])
}

/** `npm run <script>` and its equivalents, as argv so script names never reach a shell. */
export function scriptArgv(packageManager: string | undefined, name: string) {
  const manager = packageManager === 'pnpm' || packageManager === 'yarn' || packageManager === 'bun' ? packageManager : 'npm'
  return [manager, 'run', name]
}

export function LocalReposTab({ environment, threadId }: ExperimentalThreadTabProps) {
  const environmentId = environment?.id ?? ''
  const query = experimental_useRpcQuery({ contract: rpcContract, method: 'projectView', input: { environmentId }, enabled: !!environment })
  const navigate = useBbNavigate()
  const sdk = useSdk()
  const composer = experimental_useActiveComposer()
  useLiveRefresh(query.refetch, !!environment)
  const uiUrl = query.data?.uiUrl
  const project = query.data?.result?.state === 'ready' ? query.data.result.project : undefined
  const helper = query.data?.result?.helper
  const packageManager = project?.packageManager
  const refetch = query.refetch

  const runScript = useCallback((name: string) => {
    if (!environment) return
    void (async () => {
      try {
        const terminal = await sdk.terminals.create({ scope: { kind: 'environment', environmentId: environment.id }, cols: 120, rows: 32, title: name, start: { mode: 'argv', argv: scriptArgv(packageManager, name) } })
        await navigate.experimental_openTerminal({ terminalId: terminal.id })
      } catch (error) {
        experimental_showErrorToast({ error, fallbackMessage: `Could not run ${name} in a terminal.` })
      }
    })()
  }, [environment, sdk, navigate, packageManager])

  const askAgent = useCallback((prompt: string) => {
    composer?.insert(prompt, { at: 'end', block: true })
    composer?.focus()
  }, [composer])

  const controller = usePanelController({
    environmentId,
    projectId: project?.id ?? '',
    // Project-relative paths match the workspace when it is the project or a worktree of it.
    linkFiles: project?.match === 'exact' || project?.match === 'main-checkout',
    tools: helper?.tools ?? [],
    supportedChecks: helper?.supportedChecks ?? [],
    onFinished: useCallback(() => { void refetch() }, [refetch]),
    runScript: environment ? runScript : undefined,
    askAgent: composer && threadId ? askAgent : undefined,
  })

  return (
    <LocalReposRoot label="Local Repos" scroll>
      <PanelProvider value={controller}>
      <Panel
        workspace={environment ? query.data?.workspace : 'no-workspace'}
        result={query.data?.result}
        loading={query.isLoading}
        refreshing={query.isFetching}
        error={query.error?.message}
        onRefresh={() => void query.refetch()}
        onOpenInLocalRepos={uiUrl ? id => { navigate.openUrl(`${new URL(uiUrl).origin}/?project=${id}`) } : undefined}
      />
      </PanelProvider>
    </LocalReposRoot>
  )
}

/** Hidden unless a helper answers on the thread's machine (or "Always show the tab" is on). */
export function useLocalReposTabVisible({ environment }: ExperimentalThreadTabProps): boolean {
  const query = experimental_useRpcQuery({ contract: rpcContract, method: 'detect', input: { environmentId: environment?.id ?? '' }, enabled: !!environment })
  return !!environment && !!query.data?.visible
}

export function ConnectionCheck() {
  const query = experimental_useRpcQuery({ contract: rpcContract, method: 'connectionCheck', input: null })
  return (
    <LocalReposRoot label="Local Repos connection check">
      {query.isLoading && <p role="status">Checking each machine…</p>}
      {query.error && <p role="alert">{query.error.message}</p>}
      {query.data?.hosts.map(host => (
        <section key={host.hostId} className="lr-card" aria-label={host.name}>
          <h3 className="lr-section-title"><span>{host.name}</span><span className="lr-count">{!host.online ? 'Offline' : host.result?.state === 'ready' ? 'Connected' : 'Needs setup'}</span></h3>
          {host.online && host.result?.state === 'ready' && host.result.helper
            ? <div className="lr-card-body lr-meta"><span>Local Repos {host.result.helper.appVersion}</span><span>Grants: {host.result.helper.capabilities.join(', ')}</span>{!host.result.helper.resolvePath && <span>Update Local Repos to match folders inside projects.</span>}</div>
            : host.online && <StateNotice result={host.result} />}
        </section>
      ))}
      <button type="button" className="lr-button lr-button-outline" onClick={() => void query.refetch()} disabled={query.isFetching}>Check again</button>
    </LocalReposRoot>
  )
}

export default definePluginApp(app => {
  app.slots.experimental_tab({
    context: { kind: 'thread' },
    availability: 'fixed',
    id: 'local-repos',
    title: 'Local Repos',
    icon: 'local-repos/mark',
    layout: 'flush',
    component: LocalReposTab,
    useVisible: useLocalReposTabVisible,
  })
  app.slots.settingsSection({
    id: 'connection',
    title: 'Connection check',
    description: 'Whether each machine runs Local Repos with MCP access for bb.',
    component: ConnectionCheck,
  })
})
