import { afterEach, beforeEach, expect, it } from 'vitest'
import { chmod, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { checkEndpoint, expandHome, readCredential } from './credential.js'

const token = 'a'.repeat(48)
let dir: string
beforeEach(async () => { dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'lr-cred-'))) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

async function file(content: unknown, mode = 0o600, name = 'client.json') {
  const target = path.join(dir, name)
  await writeFile(target, typeof content === 'string' ? content : JSON.stringify(content), { mode })
  await chmod(target, mode)
  return target
}

it('reads an owner-only client file and defaults the endpoint', async () => {
  const credential = await readCredential(await file({ token }))
  expect(credential.token).toBe(token)
  expect(credential.url.href).toBe('http://127.0.0.1:4318/mcp')
  expect((await readCredential(await file({ token, url: 'http://127.0.0.1:9999/mcp' }))).url.port).toBe('9999')
})

it('rejects unsafe or malformed files without echoing their contents', async () => {
  await expect(readCredential(path.join(dir, 'missing.json'))).rejects.toThrow(/No credential file/)
  await expect(readCredential(await file({ token }, 0o644))).rejects.toThrow(/chmod 600/)
  await expect(readCredential(await file('{not json'))).rejects.toThrow(/not valid JSON/)
  await expect(readCredential(await file({ token: 'short-secret' }))).rejects.toThrow(/43–128/)
  await expect(readCredential(await file({ token: 'short-secret' }))).rejects.not.toThrow(/short-secret/)
  await expect(readCredential(await file({ token, extra: true }))).rejects.toThrow(/token/)
  const real = await file({ token }, 0o600, 'real.json')
  await symlink(real, path.join(dir, 'link.json'))
  await expect(readCredential(path.join(dir, 'link.json'))).rejects.toThrow(/symbolic link/)
  await expect(readCredential('relative.json')).rejects.toThrow(/absolute/)
})

it('accepts only a plain loopback MCP endpoint', () => {
  expect(() => checkEndpoint('http://127.0.0.1:4318/mcp')).not.toThrow()
  for (const value of ['https://127.0.0.1:4318/mcp', 'http://localhost:4318/mcp', 'http://10.0.0.2:4318/mcp', 'http://127.0.0.1:4318/api', 'http://u:p@127.0.0.1:4318/mcp', 'http://127.0.0.1:4318/mcp?x=1', 'nope']) {
    expect(() => checkEndpoint(value), value).toThrow()
  }
})

it('expands a leading ~/ only', () => {
  expect(expandHome('~/x/y.json', '/home/me')).toBe('/home/me/x/y.json')
  expect(expandHome('/abs/~/y.json', '/home/me')).toBe('/abs/~/y.json')
})
