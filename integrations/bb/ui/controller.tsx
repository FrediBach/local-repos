import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRpc } from '@get-bb/plugin-sdk/app'
import type { z } from 'zod'
import type { OperationView, PanelAction, PanelRead, rpcContract } from '../contract.js'
import { maintenancePlan, maintenanceResult, operationResponse, type MaintenancePlan } from './schemas.js'

const POLL_MS = 1000

export interface Activity { label: string; operation?: OperationView }
export interface Notice { tone: 'good' | 'danger' | 'neutral'; text: string }

export interface PanelController {
  /** Whether this bb client may call the tool (registration reflects every Local Repos grant). */
  can(tool: string): boolean
  /** The bb environment; project-relative paths open in bb only when `linkFiles` is true. */
  environmentId: string
  linkFiles: boolean
  /** Checks this client may run, from Local Repos server info. */
  supportedChecks: readonly string[]
  /** One Local Repos operation runs at a time per client. */
  activity?: Activity
  notice?: Notice
  plan?: MaintenancePlan
  run(action: PanelAction, label: string): void
  cancel(): void
  dismiss(): void
  discardPlan(): void
  read<T extends z.ZodType>(read: PanelRead, schema: T): Promise<z.infer<T>>
  loadPreview(): Promise<{ mimeType?: string; data?: string }>
  runScript?: (name: string) => void
  askAgent?: (prompt: string) => void
}

const Context = createContext<PanelController | null>(null)
/** The controller, or null where the panel only displays data (no project or no actions). */
export const usePanel = () => useContext(Context)
export function PanelProvider({ value, children }: { value: PanelController; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}

function summarize(label: string, response: z.infer<typeof operationResponse>): { notice?: Notice; plan?: MaintenancePlan } {
  const { operation } = response
  if (operation.state === 'cancelled') return { notice: { tone: 'neutral', text: `${label} was cancelled.` } }
  if (operation.state === 'failed') return { notice: { tone: 'danger', text: `${label} failed${operation.error ? `: ${operation.error.message}` : '.'}` } }
  for (const row of response.rows?.items ?? []) {
    const plan = maintenancePlan.safeParse((row as { plan?: unknown }).plan)
    if ((row as { kind?: unknown }).kind === 'maintenance-plan' && plan.success) return { plan: plan.data }
    const result = maintenanceResult.safeParse(row)
    if (result.success) {
      const { status, completed, attempted, cleanupAttempted, unknowns } = result.data
      const what = cleanupAttempted ? 'Deleted node_modules' : `Updated ${completed.length} of ${attempted.length} package${attempted.length === 1 ? '' : 's'}`
      return { notice: { tone: status === 'succeeded' && !unknowns.length ? 'good' : 'danger', text: status === 'succeeded' ? `${what}. Reports for this package workspace were cleared; run checks again.` : `${what}, then stopped: ${unknowns[0] ?? 'see Local Repos for details.'}` } }
    }
  }
  return { notice: { tone: 'good', text: `${label} finished.` } }
}

/** Drive Local Repos operations for one project in one bb environment. */
export function usePanelController({ environmentId, projectId, linkFiles = false, tools, supportedChecks, onFinished, runScript, askAgent }: {
  environmentId: string
  projectId: string
  linkFiles?: boolean
  tools: readonly string[]
  supportedChecks: readonly string[]
  onFinished: () => void
  runScript?: (name: string) => void
  askAgent?: (prompt: string) => void
}): PanelController {
  const rpc = useRpc<typeof rpcContract>()
  const [activity, setActivity] = useState<Activity>()
  const [notice, setNotice] = useState<Notice>()
  const [plan, setPlan] = useState<MaintenancePlan>()
  const live = useRef(true)
  const timer = useRef<number | undefined>(undefined)
  const finished = useRef(onFinished)
  finished.current = onFinished
  useEffect(() => { live.current = true; return () => { live.current = false; window.clearTimeout(timer.current) } }, [])
  // A different project ends tracking; the operation itself keeps running in Local Repos.
  useEffect(() => { setActivity(undefined); setPlan(undefined); setNotice(undefined) }, [projectId])

  const poll = useCallback((label: string, operationId: string) => {
    timer.current = window.setTimeout(async () => {
      if (!live.current) return
      let response
      try { response = await rpc.call('operation', { environmentId, operationId }) }
      catch { response = undefined }
      if (!live.current) return
      if (!response?.ok) {
        setActivity(undefined)
        setNotice({ tone: 'danger', text: response ? response.message : `Lost track of ${label.toLowerCase()}. Refresh to see its result.` })
        return
      }
      const parsed = operationResponse.safeParse(response)
      if (!parsed.success) { setActivity(undefined); setNotice({ tone: 'danger', text: 'Local Repos returned an unexpected operation.' }); return }
      if (!parsed.data.operation.finishedAt) {
        setActivity({ label, operation: parsed.data.operation })
        poll(label, operationId)
        return
      }
      const outcome = summarize(label, parsed.data)
      setActivity(undefined)
      setNotice(outcome.notice)
      setPlan(outcome.plan)
      finished.current()
    }, POLL_MS)
  }, [rpc, environmentId])

  const run = useCallback((action: PanelAction, label: string) => {
    if (activity) return
    setNotice(undefined)
    if (action.type !== 'apply') setPlan(undefined)
    setActivity({ label })
    void (async () => {
      let outcome
      try { outcome = await rpc.call('act', { environmentId, projectId, action }) }
      catch (error) { outcome = { ok: false as const, code: 'TRANSPORT', message: error instanceof Error ? error.message : 'The request failed.' } }
      if (!live.current) return
      if (!outcome.ok) {
        setActivity(undefined)
        setNotice({ tone: 'danger', text: outcome.code === 'PROJECT_BUSY' ? 'Local Repos is still running another operation for bb, or this project is busy. Try again when it finishes.' : outcome.message })
        return
      }
      if (action.type === 'apply') setPlan(undefined)
      const operation = outcome.data as OperationView
      setActivity({ label, operation })
      poll(label, operation.operationId)
    })()
  }, [activity, rpc, environmentId, projectId, poll])

  const cancel = useCallback(() => {
    const operationId = activity?.operation?.operationId
    if (operationId) void rpc.call('operation', { environmentId, operationId, cancel: true }).catch(() => {})
  }, [activity, rpc, environmentId])

  const read = useCallback(async <T extends z.ZodType>(request: PanelRead, schema: T): Promise<z.infer<T>> => {
    const outcome = await rpc.call('read', { environmentId, projectId, read: request })
    if (!outcome.ok) throw new Error(outcome.message)
    const parsed = schema.safeParse(outcome.data)
    if (!parsed.success) throw new Error('Local Repos returned data this panel cannot show. Update the plugin.')
    return parsed.data
  }, [rpc, environmentId, projectId])

  const loadPreview = useCallback(() => rpc.call('preview', { environmentId, projectId }), [rpc, environmentId, projectId])

  return useMemo(() => ({
    can: (tool: string) => tools.includes(tool),
    environmentId,
    linkFiles,
    supportedChecks,
    activity, notice, plan, run, cancel, read, loadPreview, runScript, askAgent,
    dismiss: () => setNotice(undefined),
    discardPlan: () => setPlan(undefined),
  }), [tools, environmentId, linkFiles, supportedChecks, activity, notice, plan, run, cancel, read, loadPreview, runScript, askAgent])
}
