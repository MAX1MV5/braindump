import { createServer } from 'node:http'
import { blockOutboundFetch } from './src/server/http/outbound-fetch'
import { guarded, guardUpgrades } from './src/server/http/request-guard'

const HOST = '127.0.0.1'
const PORT = 3000

process.env.NEXT_TELEMETRY_DISABLED = '1'
blockOutboundFetch()
// Loaded after the block, so that Next.js never holds the unblocked fetch.
const { default: next } = await import('next')

const app = next({ dev: process.env.NODE_ENV !== 'production', hostname: HOST, port: PORT })
await app.prepare()

const server = createServer(guarded(app.getRequestHandler(), PORT))
guardUpgrades(server, PORT)
server.listen(PORT, HOST, () => {
  console.log(`braindump is running at http://localhost:${PORT}`)
})
