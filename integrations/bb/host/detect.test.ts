import { afterEach, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { detectHelper, helperBase, mcpEnabled } from './detect.js'

let server: Server | undefined
afterEach(async () => { await new Promise<void>(resolve => server ? server.close(() => resolve()) : resolve()); server = undefined })

async function serve(handler: (url: string) => { status: number; body: string }) {
  server = createServer((request, response) => {
    const { status, body } = handler(request.url ?? '')
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(body)
  })
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no address')
  return `http://127.0.0.1:${address.port}`
}

it('classifies the helper, other services and an empty port', async () => {
  const helper = await serve(url => url === '/api/health' ? { status: 200, body: '{"ok":true,"platform":"darwin"}' } : url === '/mcp' ? { status: 401, body: '{}' } : { status: 404, body: '{}' })
  expect(await detectHelper(helper)).toEqual({ state: 'online', platform: 'darwin' })
  expect(await mcpEnabled(helper)).toBe(true)
  await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined

  const other = await serve(() => ({ status: 200, body: '<html>' }))
  expect(await detectHelper(other)).toEqual({ state: 'not-local-repos' })
  await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined

  const disabled = await serve(url => url === '/api/health' ? { status: 200, body: '{"ok":true,"platform":"linux"}' } : { status: 404, body: '{}' })
  expect(await mcpEnabled(disabled)).toBe(false)
  await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined

  expect(await detectHelper(disabled)).toEqual({ state: 'helper-offline' })
})

it('refuses non-loopback helper URLs before sending anything', async () => {
  expect(() => helperBase('http://192.168.1.5:4318')).toThrow(/loopback/)
  expect(() => helperBase('https://127.0.0.1:4318')).toThrow(/loopback/)
  expect(helperBase('http://localhost:4318/anything').href).toBe('http://localhost:4318/')
  expect(await detectHelper('http://example.com')).toEqual({ state: 'helper-offline' })
})
