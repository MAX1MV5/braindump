import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { blockOutboundFetch } from '../src/server/http/outbound-fetch'

const unblockedFetch = globalThis.fetch
const servers: Server[] = []

beforeAll(() => blockOutboundFetch())

afterAll(() => {
  globalThis.fetch = unblockedFetch
  for (const server of servers) {
    server.closeAllConnections()
    server.close()
  }
})

// No test URL names a real host: .invalid never resolves (RFC 2606) and 192.0.2.0/24 is reserved
// for documentation (RFC 5737). The error message shows that the block rejected the URL, so the
// result does not depend on a network.
test.each([
  'https://registry.npmjs.invalid/-/package/next/dist-tags',
  'http://localhost.invalid:3000/',
  'http://127.0.0.1.invalid/',
  'http://192.0.2.1/',
])('17.3 fetch rejects %s', async (url) => {
  const message = `Blocked an outbound request to ${new URL(url).origin}`
  for (const input of [url, new URL(url), new Request(url)]) {
    await expect(fetch(input)).rejects.toThrow(message)
  }
})

async function serve(address: '127.0.0.1' | '::1'): Promise<number> {
  const server = createServer((_, res) => res.end('local'))
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, address, resolve))
  return (server.address() as AddressInfo).port
}

test('17.3 fetch still reaches the loopback host names', async () => {
  const ipv4 = await serve('127.0.0.1')
  const ipv6 = await serve('::1')
  const urls = [`http://127.0.0.1:${ipv4}/`, `http://localhost:${ipv4}/`, `http://[::1]:${ipv6}/`]
  for (const url of urls) {
    expect(await (await fetch(url)).text(), url).toBe('local')
  }
})
