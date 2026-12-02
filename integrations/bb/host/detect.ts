import type { DetectResult } from '../contract.js'

const PROBE_TIMEOUT_MS = 750

/** The helper must stay on loopback; refuse anything else before sending a request. */
export function helperBase(value: string): URL {
  const url = new URL(value)
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) {
    throw new Error('The Local Repos helper URL must be a plain http loopback address.')
  }
  return new URL(url.origin)
}

async function probe(url: URL, init: RequestInit = {}) {
  return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
}

/** Is a Local Repos helper listening? Needs no credential and never touches MCP. */
export async function detectHelper(helperUrl: string): Promise<DetectResult> {
  let response: Response
  try { response = await probe(new URL('/api/health', helperBase(helperUrl))) }
  catch { return { state: 'helper-offline' } }
  try {
    const body = await response.json() as unknown
    if (response.ok && typeof body === 'object' && body && (body as { ok?: unknown }).ok === true && typeof (body as { platform?: unknown }).platform === 'string') {
      return { state: 'online', platform: (body as { platform: string }).platform }
    }
  } catch { /* not JSON: not the helper */ }
  return { state: 'not-local-repos' }
}

/**
 * Does the helper expose MCP? An unauthenticated GET is answered with 401 by the
 * MCP route and falls through to a 404 when MCP is not configured.
 */
export async function mcpEnabled(helperUrl: string): Promise<boolean> {
  try { return (await probe(new URL('/mcp', helperBase(helperUrl)))).status !== 404 }
  catch { return false }
}
