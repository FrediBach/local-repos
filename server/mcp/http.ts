import { DevReads } from './dev'
import express, { type Express } from 'express'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { toNodeHandler } from '@modelcontextprotocol/node'
import type { HelperApplication } from '../application'
import { authenticate, type McpPolicy } from './policy'
import { createReadServer } from './server'
import { GitReads } from './git'

/** The active MCP policy. Replacing it applies new clients and grants without a restart. */
export class McpPolicyHolder {
  constructor(public current?: McpPolicy) {}
  set(policy: McpPolicy | undefined) { this.current = policy }
}

/**
 * Always mounted: without a policy, requests fall through to the REST stack
 * exactly as if MCP were absent (GET 404, other methods need the REST header).
 */
export function mountMcp(app: Express, application: HelperApplication, holder: McpPolicyHolder) {
  const git = new GitReads(application.index)
  const dev = new DevReads(application)
  const handlerSets = new WeakMap<McpPolicy, Map<string, ReturnType<typeof toNodeHandler>>>()
  const handlersFor = (policy: McpPolicy) => {
    let handlers = handlerSets.get(policy)
    if (!handlers) {
      handlers = new Map(policy.clients.map(({ principal }) => [principal.id, toNodeHandler(createMcpHandler(() => createReadServer(application, principal, git, dev), { legacy: 'stateless', maxRequestBodySize: 16 * 1024 }))]))
      handlerSets.set(policy, handlers)
    }
    return handlers
  }
  const active = new Map<string, number>()
  app.all('/mcp', (request, response, next) => {
    const policy = holder.current
    if (!policy) { next(); return }
    const handlers = handlersFor(policy)
    const principal = authenticate(policy, request.get('authorization'))
    if (!principal) { response.status(401).json({ error: 'MCP authentication required.' }); return }
    if ((active.get(principal.id) ?? 0) >= 4) { response.status(429).json({ error: 'MCP concurrent request limit reached.' }); return }
    active.set(principal.id, (active.get(principal.id) ?? 0) + 1)
    response.locals.mcpPrincipal = principal.id
    // The reservation is released after handler completion, not disconnect: Git
    // work may still be running after a client has stopped waiting.
    express.json({ limit: '16kb' })(request, response, error => {
      if (error) {
        active.set(principal.id, active.get(principal.id)! - 1)
        response.status((error as { type?: string }).type === 'entity.too.large' ? 413 : 400).json({ error: 'Invalid or oversized MCP JSON body.' })
        return
      }
      void handlers.get(principal.id)!(request, response, request.body).catch(next).finally(() => { active.set(principal.id, active.get(principal.id)! - 1) })
    })
  })
}
