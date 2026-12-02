import { createApp, HELPER_PORT } from './app'
import { existsSync } from 'node:fs'
import { loadPolicy } from './mcp/policy'
import { defaultMcpConfigPath } from './bb-integration'

// An explicit LOCAL_REPOS_MCP_CONFIG must load. The default file (written by the
// bb setup in Settings) is optional: a broken one logs a warning instead.
async function startupPolicy() {
  if (process.env.LOCAL_REPOS_MCP_CONFIG) return loadPolicy(process.env.LOCAL_REPOS_MCP_CONFIG)
  const fallback = defaultMcpConfigPath()
  if (!existsSync(fallback)) return undefined
  try { return await loadPolicy(fallback) }
  catch (error) { console.error(`Ignoring ${fallback}: ${error instanceof Error ? error.message : 'invalid configuration'}`); return undefined }
}

const { app, application } = createApp({ mcpPolicy: await startupPolicy(), operationLogger: event => console.error('[local-repos:mcp]', JSON.stringify(event)) })
const server = app.listen(HELPER_PORT, '127.0.0.1', () => {
  console.log(`Local Repos helper is listening at http://127.0.0.1:${HELPER_PORT}`)
})

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${HELPER_PORT} is already in use. Stop the other helper before starting this one.` : error.message)
  process.exitCode = 1
})

let stopping = false
async function shutdown() {
  if (stopping) return
  stopping = true
  server.close()
  await application.shutdown()
  process.exit(0)
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
