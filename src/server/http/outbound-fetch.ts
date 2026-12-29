const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']

/**
 * Makes globalThis.fetch reject every URL that is not on this machine (requirement 17.3).
 * Call it before Next.js loads: the development server otherwise calls the npm registry.
 */
export function blockOutboundFetch(): void {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    if (!LOOPBACK_HOSTS.includes(url.hostname)) {
      throw new TypeError(`Blocked an outbound request to ${url.origin}`)
    }
    return originalFetch(input, init)
  }
}
