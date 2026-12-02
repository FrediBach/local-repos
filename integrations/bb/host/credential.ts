import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'

/** The same file the Local Repos stdio bridge reads: `{ "url": "http://127.0.0.1:4318/mcp", "token": "…" }`. */
const clientFile = z.strictObject({
  url: z.string().default('http://127.0.0.1:4318/mcp'),
  token: z.string().regex(/^[a-zA-Z0-9_-]{43,128}$/),
})
export interface Credential { url: URL; token: string }

export class CredentialError extends Error {}

const MAX_BYTES = 64 * 1024

export function expandHome(file: string, home = os.homedir()) {
  if (file === '~') return home
  return file.startsWith('~/') ? path.join(home, file.slice(2)) : file
}

/** Accept only a plain loopback MCP endpoint, as the stdio bridge does. */
export function checkEndpoint(value: string): URL {
  let url: URL
  try { url = new URL(value) } catch { throw new CredentialError('The credential file has an invalid helper URL.') }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== '/mcp' || url.username || url.password || url.search || url.hash) {
    throw new CredentialError('The credential URL must be http://127.0.0.1:<port>/mcp without credentials or query parameters.')
  }
  return url
}

/** Read an owner-only regular file without following a final symlink. Never echo its contents in errors. */
export async function readCredential(file: string): Promise<Credential> {
  const filename = expandHome(file)
  if (!path.isAbsolute(filename)) throw new CredentialError('The credential file path must be absolute or start with ~/.')
  let handle
  try { handle = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW) }
  catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    throw new CredentialError(code === 'ENOENT' ? `No credential file at ${file}.` : code === 'ELOOP' ? 'The credential file must not be a symbolic link.' : 'The credential file cannot be read.')
  }
  try {
    const info = await handle.stat()
    if (!info.isFile()) throw new CredentialError('The credential path is not a regular file.')
    if (info.size > MAX_BYTES) throw new CredentialError('The credential file is larger than 64 KiB.')
    if (process.platform !== 'win32' && ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.())) {
      throw new CredentialError('The credential file must be owned by you and private (chmod 600).')
    }
    const bytes = Buffer.alloc(MAX_BYTES + 1)
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
    let parsed: unknown
    try { parsed = JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')) } catch { throw new CredentialError('The credential file is not valid JSON.') }
    const config = clientFile.safeParse(parsed)
    if (!config.success) throw new CredentialError('The credential file needs a "token" of 43–128 URL-safe characters and an optional "url".')
    return { url: checkEndpoint(config.data.url), token: config.data.token }
  } finally {
    await handle.close()
  }
}
