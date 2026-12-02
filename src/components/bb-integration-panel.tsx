import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, CircleDashed, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { readBbIntegration, setupBbIntegration } from '@/lib/api'
import type { BbIntegrationStatus, ScanProgress } from '@/types'
import './bb-integration-panel.css'

type Step = { label: string; detail: string; state: 'done' | 'todo' | 'blocked' }

/** One row per thing setup checks or changes, in the order it handles them. */
export type BbAccess = 'read' | 'full'
const accessLabels: Record<BbAccess, string> = { read: 'read-only access', full: 'full control' }

export function bbSetupSteps(status: BbIntegrationStatus, rootPath: string, access: BbAccess = status.mcp.access === 'read' ? 'read' : 'full'): Step[] {
  const { bb, plugin, mcp, credential } = status
  const shared = mcp.client && mcp.roots.includes(rootPath) && mcp.access === access
  return [
    bb.state === 'running'
      ? { label: 'bb', detail: bb.compatible ? `Running, version ${bb.version}.` : `Version ${bb.version} is running. Update bb to ${bb.requiredVersion} or newer.`, state: bb.compatible ? 'done' : 'blocked' }
      : { label: 'bb', detail: bb.state === 'not-running' ? 'Installed but not running. Start bb.' : 'Not found on this computer. Install the bb desktop app or run npx bb-app.', state: 'blocked' },
    { label: 'Access for bb', detail: shared ? `bb has ${accessLabels[access]} for this folder through ${mcp.configPath}.` : `Gives bb ${accessLabels[access]} for this folder in ${mcp.configPath}.`, state: shared ? 'done' : 'todo' },
    { label: 'Credential', detail: credential.present ? `Saved in ${credential.path}.` : `Saves a private token to ${credential.path}.`, state: credential.present && shared ? 'done' : 'todo' },
    plugin.available
      ? { label: 'Plugin', detail: plugin.state === 'running' ? 'Installed and running in bb.' : plugin.state === 'disabled' ? 'Installed but disabled. Setup installs it again.' : plugin.state === 'failed' ? `Installed but not running${plugin.detail ? `: ${plugin.detail}` : '.'}` : plugin.state === 'other-source' ? 'A different copy is installed. Setup replaces it with this checkout.' : 'Installs the Local Repos plugin into bb.', state: plugin.state === 'running' ? 'done' : 'todo' }
      : { label: 'Plugin', detail: 'This checkout does not include integrations/bb.', state: 'blocked' },
  ]
}

const icons = { done: CheckCircle2, todo: CircleDashed, blocked: CircleAlert }

export function BbIntegrationPanel({ rootPath, onWorkingChange }: { rootPath?: string; onWorkingChange?: (working: boolean) => void }) {
  const [status, setStatus] = useState<BbIntegrationStatus>()
  const [loadError, setLoadError] = useState('')
  const [progress, setProgress] = useState<ScanProgress>()
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [changes, setChanges] = useState<string[]>()
  const [access, setAccess] = useState<BbAccess>()
  const mounted = useRef(true)
  // Set on every mount: StrictMode remounts components after a simulated unmount.
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const refresh = useCallback(async () => {
    setLoadError('')
    try {
      const next = await readBbIntegration()
      if (!mounted.current) return
      setStatus(next)
      setAccess(current => current ?? (next.mcp.access === 'read' ? 'read' : 'full'))
    }
    catch (reason) { if (mounted.current) setLoadError(reason instanceof Error ? reason.message : 'Could not read the bb setup.') }
  }, [])
  useEffect(() => { if (rootPath) void refresh() }, [rootPath, refresh])

  if (!rootPath) {
    return <fieldset className="settings-section bb-setup"><legend>bb</legend>
      <p>Connect a folder through the local helper to set up the bb plugin. The hosted app and browser folder access cannot configure local tools.</p>
    </fieldset>
  }

  const selected: BbAccess = access ?? 'full'
  async function setup() {
    if (!rootPath) return
    setRunning(true); onWorkingChange?.(true); setError(''); setChanges(undefined); setProgress({ phase: 'Starting' })
    try {
      const result = await setupBbIntegration(rootPath, selected, value => { if (mounted.current) setProgress(value) })
      if (!mounted.current) return
      setStatus(result.status); setChanges(result.changes)
    } catch (reason) {
      if (mounted.current) { setError(reason instanceof Error ? reason.message : 'Setup failed.'); void refresh() }
    } finally {
      onWorkingChange?.(false)
      if (mounted.current) { setRunning(false); setProgress(undefined) }
    }
  }

  const steps = status ? bbSetupSteps(status, rootPath, selected) : []
  const blocked = steps.some(step => step.state === 'blocked')
  const done = !!status && steps.every(step => step.state === 'done')
  return <fieldset className="settings-section bb-setup" aria-busy={running}><legend>bb</legend>
    <p>Show Local Repos stats beside each <a href="https://getbb.app/" target="_blank" rel="noreferrer">bb</a> thread that works in a project from this folder. Setup grants bb access to <code>{rootPath}</code>, then installs the plugin through bb. Run it again at any time to change the access level.</p>
    <div className="bb-setup-access" role="radiogroup" aria-label="Access for bb">
      <label><input type="radio" name="bb-access" value="full" checked={selected === 'full'} disabled={running} onChange={() => setAccess('full')} />
        <span><strong>Full control</strong>Run checks, capture previews, start and stop dev servers, read the README and server logs, and update packages after you confirm each plan in bb. Checks and dev servers run project code and may contact package registries.</span></label>
      <label><input type="radio" name="bb-access" value="read" checked={selected === 'read'} disabled={running} onChange={() => setAccess('read')} />
        <span><strong>Read only</strong>Show project metadata, cached reports, and local Git history. bb cannot run anything or read file contents.</span></label>
    </div>
    {loadError && <p role="alert" className="settings-save-error">{loadError}</p>}
    {!status && !loadError && <p role="status" className="bb-setup-status"><Loader2 size={14} className="spinning" aria-hidden="true" />Checking bb…</p>}
    {status && <ul className="bb-setup-steps" aria-label="bb setup checklist">
      {steps.map(step => {
        const Icon = icons[step.state]
        return <li key={step.label} className={`bb-setup-step is-${step.state}`}>
          <Icon size={16} aria-hidden="true" />
          <div><strong>{step.label}</strong><span>{step.detail}</span></div>
          <span className="sr-only">{step.state === 'done' ? 'Done' : step.state === 'blocked' ? 'Needs attention' : 'Setup will do this'}</span>
        </li>
      })}
    </ul>}
    <div className="bb-setup-actions">
      <Button type="button" variant={done ? 'outline' : 'default'} size="sm" disabled={!status || blocked || running} onClick={() => void setup()}>
        {running && <Loader2 size={14} className="spinning" aria-hidden="true" />}{running ? 'Setting up…' : done ? 'Run setup again' : 'Set up bb'}
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={running} onClick={() => void refresh()}><RefreshCw size={14} aria-hidden="true" />Check again</Button>
    </div>
    <div aria-live="polite" className="bb-setup-live">
      {progress && <p className="bb-setup-status">{progress.phase}{progress.detail ? ` — ${progress.detail}` : ''}</p>}
      {changes && <div className="bb-setup-result"><p><strong>{done ? 'bb is ready.' : 'Setup finished.'}</strong> {done ? 'Open a thread in bb and choose the Local Repos tab beside it.' : 'Check the remaining items above.'}</p>
        {!!changes.length && <ul>{changes.map(change => <li key={change}>{change}</li>)}</ul>}</div>}
    </div>
    {error && <p role="alert" className="settings-save-error">{error}</p>}
    {blocked && status?.bb.state === 'running' && !status.bb.compatible && <p className="watcher-hint">Update bb from its Settings → Updates page, then choose Check again.</p>}
  </fieldset>
}
