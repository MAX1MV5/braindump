/**
 * Smoke test: `npm run dev` hot reloads through the custom server (requirements 19.6, 19.7,
 * 17.10), and port 3000 refuses connections on every non-loopback IPv4 address (16.1).
 *
 *   npx tsx scripts/smoke/dev-hot-reload.ts
 *
 * Port 3000 must be free. The script edits src/app/page.tsx while it runs and puts the original
 * bytes back before it exits. It runs on Windows only (taskkill, PowerShell).
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const ROOT = path.resolve(import.meta.dirname, '../..')
const PAGE = path.join(ROOT, 'src/app/page.tsx')
const PORT = 3000
const HOSTS = ['localhost', '127.0.0.1']
// HMR messages that mean the server is still compiling or announcing a change.
const CHANGE_TYPES = ['building', 'built', 'serverComponentChanges', 'reloadPage']

interface HmrSocket {
  host: string
  socket: WebSocket
  types: string[] // message types in order of arrival
  lastChangeAt: number
}

// Node's WebSocket takes an init object that the DOM types lack. It is needed to send the Origin
// header that a browser sends, which the Next.js development server checks.
const NodeWebSocket = WebSocket as unknown as new (
  url: string,
  init: { headers: Record<string, string> },
) => WebSocket

const original = readFileSync(PAGE)
const sockets: HmrSocket[] = []
let server: ChildProcess | undefined
let serverOutput = ''

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex')

async function waitFor(what: string, seconds: number, done: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + seconds * 1000
  while (!(await done())) {
    assert(Date.now() < deadline, `Timed out after ${seconds} s waiting for ${what}`)
    await sleep(200)
  }
}

/** 'connected', or why the connection to the port on `host` failed. */
function probe(host: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect({ host, port: PORT })
    const finish = (outcome: string) => {
      socket.destroy()
      resolve(outcome)
    }
    socket.setTimeout(10_000, () => finish('timeout'))
    socket.once('connect', () => finish('connected'))
    socket.once('error', (error: NodeJS.ErrnoException) => finish(error.code ?? error.message))
  })
}

async function getPage(host: string): Promise<string> {
  const url = `http://${host}:${PORT}/`
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  assert.equal(response.status, 200, `GET ${url} returned ${response.status}`)
  return response.text()
}

/** Opens the HMR socket that the page in `html`, loaded from `host`, would open. */
async function openHmrSocket(host: string, html: string): Promise<void> {
  const id = /self\.__next_r="([^"]+)"/.exec(html)?.[1]
  assert(id, `The page from ${host} carries no HMR request id`)
  const url = `ws://${host}:${PORT}/_next/hmr?id=${id}`
  const socket = new NodeWebSocket(url, { headers: { Origin: `http://${host}:${PORT}` } })
  const hmr: HmrSocket = { host, socket, types: [], lastChangeAt: Date.now() }
  sockets.push(hmr)
  socket.addEventListener('message', ({ data }) => {
    if (typeof data !== 'string') return // binary React debug data
    const { type } = JSON.parse(data)
    hmr.types.push(type)
    if (CHANGE_TYPES.includes(type)) hmr.lastChangeAt = Date.now()
  })
  await waitFor(`the ${host} socket to sync`, 60, () => {
    assert(socket.readyState < WebSocket.CLOSING, `The ${host} socket closed`)
    return hmr.types.includes('sync')
  })
  console.log(`ok  HMR socket open: ${url}`)
}

/**
 * Wraps the page's default export so that it also renders the marker. This does not depend on
 * what the page renders, so the script keeps working when the page changes.
 */
function withMarker(source: string, marker: string): string {
  const defaultExport = /^export default (?=(?:async )?function (\w+))/m
  const name = defaultExport.exec(source)?.[1]
  assert(name, 'page.tsx has no "export default function"')
  return `${source.replace(defaultExport, '')}
export default function HmrSmokePage(props: any) {
  return (
    <>
      <${name} {...props} />
      <p>${marker}</p>
    </>
  )
}
`
}

/** The ids of a process and all of its descendants. */
function processTree(root: number): number[] {
  const command =
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }'
  const list = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
  })
  assert.equal(list.status, 0, `Could not list processes: ${list.stderr}`)
  const pairs = list.stdout.trim().split(/\r?\n/).map((line) => line.split(' ').map(Number))
  const tree = [root]
  for (const pid of tree) {
    for (const [child, parent] of pairs) if (parent === pid && !tree.includes(child)) tree.push(child)
  }
  return tree
}

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

function restorePage(): void {
  if (!readFileSync(PAGE).equals(original)) writeFileSync(PAGE, original)
}

/** Kills `npm run dev` and everything it started. Returns the ids that were in that tree. */
function killServer(): number[] {
  if (server?.pid === undefined) return []
  const tree = processTree(server.pid)
  spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'])
  server = undefined
  return tree
}

async function run(): Promise<void> {
  console.log(`page.tsx before: sha256 ${sha256(original)}`)
  for (const host of ['127.0.0.1', '::1']) {
    assert.notEqual(await probe(host), 'connected', `Port ${PORT} is already in use on ${host}`)
  }

  server = spawn('npm run dev', { cwd: ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [server.stdout, server.stderr]) {
    stream?.on('data', (chunk) => (serverOutput += chunk))
  }
  await waitFor('npm run dev to listen', 120, async () => {
    assert(server?.exitCode === null, 'npm run dev exited')
    return (await probe('127.0.0.1')) === 'connected'
  })

  // One page load per host, as two browser tabs would do, so each socket has its own page's id.
  for (const host of HOSTS) await openHmrSocket(host, await getPage(host))

  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const { address, family, internal } of addresses ?? []) {
      if (family !== 'IPv4' || internal) continue
      const outcome = await probe(address)
      console.log(`    ${address}:${PORT} (${name}): ${outcome}`)
      assert.equal(outcome, 'ECONNREFUSED', `${address}:${PORT} was not refused`)
    }
  }
  console.log('ok  every non-loopback IPv4 address listed above refused the connection')

  await waitFor('the first compilation to settle', 60, () =>
    sockets.every((s) => Date.now() - s.lastChangeAt > 3000),
  )

  const marker = `hmr-smoke-${Date.now().toString(36)}`
  const seen = sockets.map((s) => s.types.length)
  writeFileSync(PAGE, withMarker(original.toString(), marker))
  for (const [i, s] of sockets.entries()) {
    await waitFor(`an update on the ${s.host} socket`, 60, () =>
      s.types.slice(seen[i]).includes('serverComponentChanges'),
    )
    console.log(`ok  ${s.host} socket received: ${s.types.slice(seen[i]).join(', ')}`)
  }

  for (const host of HOSTS) {
    await waitFor(`the new marker from ${host}`, 30, async () =>
      (await getPage(host)).includes(`<p>${marker}</p>`),
    )
    console.log(`ok  GET / through ${host} serves ${marker}`)
  }
}

// Last resort when the script ends early, for example on Ctrl+C. Both calls are synchronous.
process.on('exit', () => {
  restorePage()
  killServer()
})
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) {
  process.on(signal, () => process.exit(1))
}

try {
  await run()
} catch (error) {
  process.exitCode = 1
  console.error('FAIL:', error)
  for (const s of sockets) {
    console.error(`${s.host} socket, last messages: ${s.types.slice(-20).join(', ')}`)
  }
} finally {
  for (const { socket } of sockets) socket.close()
  restorePage()
  console.log(`page.tsx after:  sha256 ${sha256(readFileSync(PAGE))}`)
  const tree = killServer()
  if (tree.length > 0) {
    await waitFor(`processes ${tree.join(', ')} to stop`, 30, async () => {
      return !tree.some(isRunning) && (await probe('127.0.0.1')) === 'ECONNREFUSED'
    })
    console.log(`ok  all ${tree.length} processes stopped, port ${PORT} refuses connections`)
  }
  const lastOutput = serverOutput.trim().split('\n').slice(-30).join('\n')
  console.log(`--- npm run dev, last output ---\n${lastOutput}\n--------------------------------`)
}
if (!process.exitCode) console.log('PASS: dev hot reload')
