import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'

export type RequestCheck = 'ok' | 'bad_host' | 'bad_origin'

export type Handler = (req: IncomingMessage, res: ServerResponse) => unknown

const READ_ONLY_METHODS = ['GET', 'HEAD', 'OPTIONS']

// Node header values are strings or arrays, so only a Fetch API Headers object has a get method.
function isFetchHeaders(headers: IncomingMessage['headers'] | Headers): headers is Headers {
  return typeof headers.get === 'function'
}

/**
 * The Host and Origin rules (requirements 16.2 to 16.4). server.ts passes Node requests
 * and Route Handlers pass Fetch API requests.
 */
export function checkRequest(req: IncomingMessage | Request, port: number): RequestCheck {
  const { headers } = req
  const read = (name: 'host' | 'origin') =>
    isFetchHeaders(headers) ? (headers.get(name) ?? undefined) : headers[name]

  const host = read('host')
  const allowedHosts = [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]
  if (host === undefined || !allowedHosts.includes(host)) return 'bad_host'

  const origin = read('origin')
  const readOnly = READ_ONLY_METHODS.includes(req.method ?? '')
  if (!readOnly && origin !== undefined && origin !== `http://${host}`) return 'bad_origin'
  return 'ok'
}

function securityHeaders(dev: boolean): Record<string, string> {
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      // The Next.js development build needs eval.
      `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; '),
    'X-DNS-Prefetch-Control': 'off',
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
}

function isAllowOrigin(name: unknown): boolean {
  return String(name).toLowerCase() === 'access-control-allow-origin'
}

// Takes one writeHead argument. Status codes and messages pass through. With headers already
// set, as guarded does, Node takes the headers argument as an object or a flat name, value list.
function withoutAllowOrigin(arg: unknown): unknown {
  if (Array.isArray(arg)) return arg.filter((_, i) => !isAllowOrigin(arg[i - (i % 2)]))
  if (typeof arg !== 'object' || arg === null) return arg
  return Object.fromEntries(Object.entries(arg).filter(([name]) => !isAllowOrigin(name)))
}

// Node sends the headers of every response through writeHead, including the implicit send
// from write and end, so this is the one place that has to drop the header.
function dropAllowOrigin(res: ServerResponse): void {
  const writeHead = res.writeHead
  res.writeHead = (...args: unknown[]) => {
    if (!res.headersSent) res.removeHeader('Access-Control-Allow-Origin')
    return Reflect.apply(writeHead, res, args.map(withoutAllowOrigin))
  }
}

/**
 * Closes upgrade (WebSocket) requests that fail the check. The listener is prepended so that it
 * runs before the one Next.js adds on the first request, which handles the accepted upgrades.
 */
export function guardUpgrades(server: Server, port: number): void {
  server.prependListener('upgrade', (req: IncomingMessage, socket: Duplex) => {
    if (checkRequest(req, port) !== 'ok') socket.destroy()
  })
}

/**
 * Wraps the Next.js request handler. A foreign Host or Origin gets 403 with an empty body.
 * Other requests get the security headers and go on to the handler.
 */
export function guarded(
  handler: Handler,
  port: number,
  dev = process.env.NODE_ENV !== 'production',
): Handler {
  const headers = securityHeaders(dev)
  return (req, res) => {
    if (checkRequest(req, port) !== 'ok') {
      res.statusCode = 403
      res.end()
      return
    }
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    dropAllowOrigin(res)
    return handler(req, res)
  }
}
