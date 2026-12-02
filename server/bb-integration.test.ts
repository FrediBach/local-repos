import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, request, type Server } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createApp } from './app'
import { versionAtLeast, type CommandRunner } from './bb-integration'

let temp: string, home: string, root: string, pluginDirectory: string, dataDir: string
let bbServer: Server | undefined, helperServer: Server
let helper: ReturnType<typeof createApp>
let bbVersion: string, installed: boolean
const commands: { command: string; args: string[] }[] = []

const run: CommandRunner = async (command, args) => {
  commands.push({ command: path.basename(command), args })
  if (args[0] === 'plugin' && args[1] === 'install') installed = true
  return { stdout: '{}' }
}

async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  return address.port
}

async function startBb() {
  bbServer = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/api/v1/system/version') res.end(JSON.stringify({ currentVersion: bbVersion }))
    else if (req.url === '/api/v1/plugins') res.end(JSON.stringify({ plugins: installed ? [{ id: 'local-repos', rootDir: pluginDirectory, enabled: true, status: 'running', statusDetail: null }] : [] }))
    else res.writeHead(404).end('{}')
  })
  const port = await listen(bbServer)
  await writeFile(path.join(dataDir, 'bb-app-runtime.json'), JSON.stringify({ serverUrl: `http://127.0.0.1:${port}` }))
}

function call(method: 'GET' | 'POST', pathname: string, body?: unknown, headers: Record<string, string> = { 'X-Local-Repos': '1' }) {
  const address = helperServer.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: address.port, path: pathname, method, headers: { 'Content-Type': 'application/json', ...headers } }, res => {
      let text = ''
      res.on('data', chunk => { text += chunk })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined }))
    })
    req.on('error', reject)
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

beforeEach(async () => {
  temp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'local-repos-bb-')))
  home = path.join(temp, 'home'); root = path.join(temp, 'projects'); pluginDirectory = path.join(temp, 'plugin'); dataDir = path.join(home, '.bb')
  await mkdir(path.join(root, 'app'), { recursive: true }); await mkdir(path.join(dataDir, 'bin'), { recursive: true }); await mkdir(pluginDirectory)
  await writeFile(path.join(root, 'app', 'package.json'), JSON.stringify({ name: 'app' }))
  await writeFile(path.join(pluginDirectory, 'package.json'), JSON.stringify({ name: 'bb-plugin-local-repos', engines: { bb: '>=0.51' } }))
  await writeFile(path.join(pluginDirectory, 'package-lock.json'), '{}')
  await writeFile(path.join(dataDir, 'bin', 'bb'), '#!/bin/sh\n'); await chmod(path.join(dataDir, 'bin', 'bb'), 0o755)
  // Never probe a real bb on the default port.
  await writeFile(path.join(dataDir, 'bb-app-runtime.json'), JSON.stringify({ serverUrl: 'http://127.0.0.1:9' }))
  bbVersion = '0.51.0'; installed = false; commands.length = 0
  helper = createApp({ bb: { home, env: {}, pluginDirectory, run, helperPort: 4318 } })
  helperServer = helper.app.listen(0, '127.0.0.1')
  await new Promise(resolve => helperServer.once('listening', resolve))
})
afterEach(async () => {
  await helper.application.shutdown()
  await new Promise<void>(resolve => helperServer.close(() => resolve()))
  await new Promise<void>(resolve => bbServer ? bbServer.close(() => resolve()) : resolve()); bbServer = undefined
  await rm(temp, { recursive: true, force: true })
})

describe('bb integration', () => {
  it('reports missing, stopped and outdated bb without changing anything', async () => {
    await rm(path.join(dataDir, 'bin', 'bb'))
    expect((await helper.bb.status()).bb).toMatchObject({ state: 'not-installed', compatible: false })
    await writeFile(path.join(dataDir, 'bin', 'bb'), '#!/bin/sh\n'); await chmod(path.join(dataDir, 'bin', 'bb'), 0o755)
    await writeFile(path.join(dataDir, 'bb-app-runtime.json'), JSON.stringify({ serverUrl: 'http://127.0.0.1:9' }))
    expect((await helper.bb.status()).bb.state).toBe('not-running')
    bbVersion = '0.50.1'
    await startBb()
    await helper.application.scan(root)
    const status = await helper.bb.status()
    expect(status).toMatchObject({ bb: { state: 'running', version: '0.50.1', requiredVersion: '0.51', compatible: false }, plugin: { available: true, state: 'not-installed' }, mcp: { enabled: false, client: false }, ready: false })
    await expect(helper.bb.setup(root)).rejects.toThrow(/Update bb to 0.51/)
    await expect(stat(path.join(home, '.config'))).rejects.toThrow()
    expect(commands).toEqual([])
  })

  it('only shares folders the helper has scanned', async () => {
    await startBb()
    await expect(helper.bb.setup(root)).rejects.toThrow(/Scan this folder/)
    await expect(helper.bb.setup('relative')).rejects.toThrow(/Connect a folder/)
    await helper.application.scan(root)
    await expect(helper.bb.setup(path.join(root, 'app'))).rejects.toThrow(/Scan this folder/)
  })

  it('creates private MCP files, enables MCP live and installs the plugin', async () => {
    await startBb()
    await helper.application.scan(root)
    expect((await call('GET', '/mcp')).status).toBe(404)
    const result = await helper.bb.setup(root)
    expect(result.status).toMatchObject({ ready: true, plugin: { state: 'running' }, mcp: { enabled: true, client: true, roots: [root], configPath: '~/.config/local-repos/mcp.json' }, credential: { present: true, path: '~/.config/local-repos/bb-client.json' } })
    expect(result.changes).toHaveLength(5)

    const configFile = path.join(home, '.config/local-repos/mcp.json'), credentialFile = path.join(home, '.config/local-repos/bb-client.json')
    const config = JSON.parse(await readFile(configFile, 'utf8'))
    const credential = JSON.parse(await readFile(credentialFile, 'utf8'))
    expect(config).toMatchObject({ enabled: true, roots: [root], clients: [{ id: 'bb', roots: [root], capabilities: ['read', 'git'] }] })
    expect(credential).toEqual({ url: 'http://127.0.0.1:4318/mcp', token: config.clients[0].token })
    for (const file of [configFile, credentialFile]) expect((await stat(file)).mode & 0o777).toBe(0o600)
    expect((await stat(path.dirname(configFile))).mode & 0o777).toBe(0o700)

    expect((await call('GET', '/mcp')).status).toBe(401)
    expect(commands.map(entry => entry.args.slice(0, 2))).toEqual([['ci', '--ignore-scripts'], ['plugin', 'install']])
    expect(commands[1]!.args).toEqual(['plugin', 'install', pluginDirectory, '--yes', '--json'])

    // Running again changes nothing and keeps the token.
    await mkdir(path.join(pluginDirectory, 'node_modules'))
    await writeFile(path.join(pluginDirectory, 'node_modules', '.package-lock.json'), '{}')
    const again = await helper.bb.setup(root)
    expect(again.changes).toEqual(['Installed the Local Repos plugin in bb.'])
    expect(JSON.parse(await readFile(credentialFile, 'utf8')).token).toBe(credential.token)
  })

  it('keeps other clients and refuses to replace an unsafe configuration', async () => {
    await startBb()
    await helper.application.scan(root)
    const configFile = path.join(home, '.config/local-repos/mcp.json')
    await mkdir(path.dirname(configFile), { recursive: true })
    const other = { id: 'assistant', token: 'c'.repeat(48), roots: [root], capabilities: ['read', 'discovery', 'git'], discloseContent: true }
    await writeFile(configFile, JSON.stringify({ enabled: true, roots: [root], clients: [other] }), { mode: 0o644 })
    await chmod(configFile, 0o644)
    await expect(helper.bb.setup(root)).rejects.toThrow(/chmod 600/)
    expect(JSON.parse(await readFile(configFile, 'utf8')).clients).toEqual([other])

    await chmod(configFile, 0o600)
    await helper.bb.setup(root)
    const config = JSON.parse(await readFile(configFile, 'utf8'))
    expect(config.clients.map((client: { id: string }) => client.id)).toEqual(['assistant', 'bb'])
    expect(config.clients[0]).toEqual(other)
    expect(helper.mcp.current?.clients.map(client => client.principal.id)).toEqual(['assistant', 'bb'])
  })

  it('grants full control or read-only access on request', async () => {
    await startBb()
    await helper.application.scan(root)
    await expect(helper.bb.setup(root, 'admin')).rejects.toThrow(/read-only or full/)
    const full = await helper.bb.setup(root, 'full')
    expect(full.status.mcp.access).toBe('full')
    const configFile = path.join(home, '.config/local-repos/mcp.json')
    expect(JSON.parse(await readFile(configFile, 'utf8')).clients[0]).toMatchObject({ capabilities: expect.arrayContaining(['analysis', 'development', 'maintenance', 'preview']), maintenanceAutomation: ['package-update', 'vulnerability-fix', 'dependency-cleanup'], discloseContent: true })
    expect(helper.mcp.current?.clients[0]?.principal.maintenanceAutomation).toHaveLength(3)
    const read = await helper.bb.setup(root, 'read')
    expect(read.status.mcp.access).toBe('read')
    expect(JSON.parse(await readFile(configFile, 'utf8')).clients[0]).toMatchObject({ capabilities: ['read', 'git'], maintenanceAutomation: [], discloseContent: false })
  })

  it('exposes status over REST and requires the app header for setup', async () => {
    await startBb()
    expect((await call('GET', '/api/integrations/bb', undefined, {})).body).toMatchObject({ bb: { state: 'running' } })
    expect((await call('POST', '/api/integrations/bb/setup', { rootPath: root }, {})).status).toBe(403)
    expect(await call('POST', '/api/integrations/bb/setup', { rootPath: root })).toMatchObject({ status: 409, body: { error: expect.stringMatching(/Scan this folder/) } })
  })
})

it('compares bb versions numerically', () => {
  expect(versionAtLeast('0.51.0', '0.51')).toBe(true)
  expect(versionAtLeast('0.50.1', '0.51')).toBe(false)
  expect(versionAtLeast('0.100.0', '0.51')).toBe(true)
  expect(versionAtLeast('1.0.0-beta.1', '0.51')).toBe(true)
})
