// A page on another site can point its own name at 127.0.0.1 (DNS rebinding); its requests carry that name in Host.
export function isAllowedHost(hostHeader: string | undefined, port: number): boolean {
  return hostHeader === `127.0.0.1:${port}` || hostHeader === `localhost:${port}`
}
