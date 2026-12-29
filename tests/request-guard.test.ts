import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, test, vi } from 'vitest'
import { guarded, guardUpgrades } from '../src/server/http/request-guard'

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

// The production policy in the design's security header table.
const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; " +
  "base-uri 'self'; form-action 'self'; frame-ancestors 'self'"

const servers: Server[] = []

afterEach(() => {
  vi.unstubAllEnvs()
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

/**
 * Serves `guarded` on an ephemeral port, wired as in server.ts. The 'upgrade' listener added
 * here stands in for the one Next.js adds. `reached` lists the requests that got past the guard.
 */
async function start(respond: (res: ServerResponse) => void = (res) => res.end('app')) {
  const reached: string[] = []
  const server = createServer()
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const listener = guarded((req, res) => {
    reached.push(req.method!)
    respond(res)
  }, port)
  server.on('request', listener)
  server.on('upgrade', (_, socket) => {
    socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')
  })
  guardUpgrades(server, port)
  return { port, reached }
}

const allowedHosts = (port: number) => [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]

/** Sends a request on a new connection. A `host` header replaces the one Node would send. */
function send(port: number, method: string, headers: Record<string, string> = {}) {
  type Answer = { status: number; headers: IncomingHttpHeaders; body: string }
  return new Promise<Answer>((resolve, reject) => {
    const options = { host: '127.0.0.1', port, method, headers, agent: false }
    const req = request(options, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body }))
    })
    req.on('error', reject)
    req.end()
  })
}

/**
 * Sends a WebSocket upgrade request. Resolves with the status of the answer, or with
 * 'ECONNRESET' when the server closes the connection without one.
 */
function upgrade(port: number, headers: Record<string, string>, setHost = true) {
  return new Promise<number | string>((resolve) => {
    const req = request({
      host: '127.0.0.1',
      port,
      headers: { connection: 'Upgrade', upgrade: 'websocket', ...headers },
      setHost,
      agent: false,
    })
    req.on('upgrade', (res, socket) => {
      socket.end()
      resolve(res.statusCode!)
    })
    req.on('response', (res) => {
      res.resume()
      resolve(res.statusCode!)
    })
    req.on('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message))
    req.end()
  })
}

test('16.2 a request with a loopback Host and the server port reaches the app', async () => {
  const { port, reached } = await start()
  for (const host of allowedHosts(port)) {
    expect(await send(port, 'GET', { host }), host).toMatchObject({ status: 200, body: 'app' })
  }
  expect(reached).toHaveLength(3)
})

test('16.2 a request with any other Host gets an empty 403 and does not reach the app', async () => {
  const { port, reached } = await start()
  const hosts = [
    `evil.example:${port}`,
    `localhost.evil.example:${port}`,
    `127.0.0.2:${port}`,
    `localhost:${port + 1}`,
    'localhost',
    '127.0.0.1',
  ]
  for (const host of hosts) {
    for (const method of ['GET', 'POST']) {
      const answer = await send(port, method, { host })
      expect(answer, `${method} ${host}`).toMatchObject({ status: 403, body: '' })
    }
  }
  expect(reached).toEqual([])
})

test('16.3 a state-changing request from another origin gets 403 and does not reach the app', async () => {
  const { port, reached } = await start()
  const host = `localhost:${port}`
  // The last one is this server under a different name than the Host header has.
  const origins = ['http://evil.example', 'null', `https://${host}`, `http://127.0.0.1:${port}`]
  for (const origin of origins) {
    for (const method of WRITE_METHODS) {
      const answer = await send(port, method, { host, origin })
      expect(answer, `${method} from ${origin}`).toMatchObject({ status: 403, body: '' })
    }
  }
  expect(reached).toEqual([])
})

test('16.3 a state-changing request from the origin in its Host header reaches the app', async () => {
  const { port, reached } = await start()
  for (const host of allowedHosts(port)) {
    for (const method of WRITE_METHODS) {
      const answer = await send(port, method, { host, origin: `http://${host}` })
      expect(answer.status, `${method} ${host}`).toBe(200)
    }
  }
  expect(reached).toHaveLength(12)
})

test('16.3 the Origin rule does not apply to GET, HEAD, and OPTIONS', async () => {
  const { port, reached } = await start()
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    const answer = await send(port, method, { origin: 'http://evil.example' })
    expect(answer.status, method).toBe(200)
  }
  expect(reached).toEqual(['GET', 'HEAD', 'OPTIONS'])
})

test('16.4 a state-changing request without an Origin header reaches the app', async () => {
  const { port, reached } = await start()
  for (const method of WRITE_METHODS) {
    expect((await send(port, method)).status, method).toBe(200)
  }
  expect(reached).toEqual(WRITE_METHODS)
})

test.each<[string, (res: ServerResponse) => void]>([
  [
    'setHeader and end',
    (res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-App', 'yes')
      res.end()
    },
  ],
  [
    'setHeader and write',
    (res) => {
      res.setHeader('access-control-allow-origin', '*')
      res.setHeader('X-App', 'yes')
      res.write('app')
      res.end()
    },
  ],
  [
    'writeHead with an object',
    (res) => res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'X-App': 'yes' }).end(),
  ],
  [
    'writeHead with a status message',
    (res) =>
      res.writeHead(200, 'Fine', { 'access-control-allow-origin': '*', 'X-App': 'yes' }).end(),
  ],
  [
    'writeHead with a flat list',
    (res) => res.writeHead(200, ['Access-Control-Allow-Origin', '*', 'X-App', 'yes']).end(),
  ],
])('16.6 a response has no Access-Control-Allow-Origin after %s', async (_, respond) => {
  const { port } = await start(respond)
  const { status, headers } = await send(port, 'GET')
  expect(status).toBe(200)
  expect(headers).toHaveProperty('x-app', 'yes')
  expect(headers).not.toHaveProperty('access-control-allow-origin')
})

test.each([
  ['production', CSP],
  ['development', CSP.replace("script-src 'self' 'unsafe-inline'", "$& 'unsafe-eval'")],
])('16.13 a %s response forbids framing by other origins', async (mode, csp) => {
  vi.stubEnv('NODE_ENV', mode) // guarded reads it, as server.ts relies on
  const { port } = await start()
  const { headers } = await send(port, 'GET')
  expect(headers).toMatchObject({
    'content-security-policy': csp,
    'x-dns-prefetch-control': 'off',
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
  })
})

test('16.2 an upgrade request with a loopback Host and the server port is passed on', async () => {
  const { port } = await start()
  for (const host of allowedHosts(port)) {
    expect(await upgrade(port, { host, origin: `http://${host}` }), host).toBe(101)
  }
})

test('16.2 an upgrade request with any other Host is closed without an answer', async () => {
  const { port } = await start()
  for (const host of [`evil.example:${port}`, `localhost:${port + 1}`, 'localhost']) {
    expect(await upgrade(port, { host }), host).toBe('ECONNRESET')
  }
  expect(await upgrade(port, {}, false), 'no Host header').toBe('ECONNRESET')
})
