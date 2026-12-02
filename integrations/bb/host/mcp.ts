import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { Credential } from './credential.js'

const CONNECT_TIMEOUT_MS = 10_000
const CALL_TIMEOUT_MS = 10_000
/** The helper admits four concurrent requests per client; leave one for other work. */
const MAX_IN_FLIGHT = 3

/** A tool call that the helper answered with an error envelope, or a transport failure. */
export class McpCallError extends Error {
  constructor(readonly code: string, message: string, readonly status?: number) { super(message) }
}

interface Envelope { outcome: 'ok' | 'accepted' | 'error'; helperInstanceId: string; data?: unknown; error?: { code: string; message: string } }

class Semaphore {
  private active = 0
  private readonly waiting: (() => void)[] = []
  constructor(private readonly limit: number) {}
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>(resolve => this.waiting.push(resolve))
    this.active++
    try { return await work() }
    finally { this.active--; this.waiting.shift()?.() }
  }
}

/** One authenticated MCP session to the local helper, reconnected after failures. */
export class LocalReposMcp {
  private client?: Promise<Client>
  private tools?: Set<string>
  private lastStatus?: number
  private readonly gate = new Semaphore(MAX_IN_FLIGHT)
  constructor(readonly credential: Credential) {}

  private connect() {
    this.client ??= (async () => {
      const { url, token } = this.credential
      const client = new Client({ name: 'bb-plugin-local-repos', version: '0.1.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } })
      const transport = new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' },
        fetch: async (input, init) => {
          const target = new URL(input instanceof Request ? input.url : String(input))
          if (target.origin !== url.origin || target.pathname !== '/mcp') throw new McpCallError('ENDPOINT_REFUSED', 'Refused a request outside the configured helper endpoint.')
          const response = await fetch(input, { ...init, redirect: 'error' })
          this.lastStatus = response.status
          return response
        },
      })
      try {
        await client.connect(transport, { timeout: CONNECT_TIMEOUT_MS })
        this.tools = new Set((await client.listTools()).tools.map(tool => tool.name))
        return client
      } catch (error) {
        await client.close().catch(() => {})
        throw this.transportError(error)
      }
    })()
    this.client.catch(() => { this.client = undefined })
    return this.client
  }

  private transportError(error: unknown) {
    if (error instanceof McpCallError) return error
    if (this.lastStatus === 401 || this.lastStatus === 403) return new McpCallError('UNAUTHORIZED', 'The helper rejected the credential.', this.lastStatus)
    if (this.lastStatus === 429) return new McpCallError('BUSY', 'The helper is handling other requests from this client.', 429)
    return new McpCallError('UNAVAILABLE', 'Cannot reach the Local Repos MCP endpoint.', this.lastStatus)
  }

  async hasTool(name: string) {
    await this.connect()
    return this.tools?.has(`local_repos_${name}`) ?? false
  }

  async toolNames() {
    await this.connect()
    return [...this.tools ?? []].filter(name => name.startsWith('local_repos_')).map(name => name.slice('local_repos_'.length)).sort()
  }

  /** Read one binary resource as base64, or undefined when it does not exist. */
  async readBlob(uri: string): Promise<{ mimeType?: string; data: string } | undefined> {
    return this.gate.run(async () => {
      const client = await this.connect()
      let result
      try { result = await client.readResource({ uri }, { timeout: CALL_TIMEOUT_MS }) }
      catch { return undefined }
      const content = result.contents[0] as { blob?: string; mimeType?: string } | undefined
      return content?.blob ? { data: content.blob, ...(content.mimeType ? { mimeType: content.mimeType } : {}) } : undefined
    })
  }

  /** Call `local_repos_<name>` and return its `data`, or throw McpCallError with the helper's code. */
  async call<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<{ data: T; helperInstanceId: string }> {
    return this.gate.run(async () => {
      const client = await this.connect()
      let result
      try { result = await client.callTool({ name: `local_repos_${name}`, arguments: args }, { timeout: CALL_TIMEOUT_MS }) }
      catch (error) {
        this.reset()
        throw this.transportError(error)
      }
      const envelope = result.structuredContent as Envelope | undefined
      if (!envelope) throw new McpCallError('INVALID_RESPONSE', `The helper returned no structured result for ${name}.`)
      if (envelope.outcome === 'error') throw new McpCallError(envelope.error?.code ?? 'OPERATION_FAILED', envelope.error?.message ?? 'The helper reported an error.')
      return { data: envelope.data as T, helperInstanceId: envelope.helperInstanceId }
    })
  }

  reset() {
    const current = this.client
    this.client = undefined
    this.tools = undefined
    void current?.then(client => client.close()).catch(() => {})
  }
}
