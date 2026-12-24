import type { AlertKind } from '../facts/session-facts.ts'

const MOST_SHOWN_COUNT = 9

const cssToken = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

function faviconUrl(alertCount: number, badgeToken: string): string {
  const label = alertCount > MOST_SHOWN_COUNT ? `${MOST_SHOWN_COUNT}+` : String(alertCount)
  const badge = alertCount === 0
    ? ''
    : `<circle cx="22" cy="10" r="10" fill="${cssToken(badgeToken)}"/><text x="22" y="15" text-anchor="middle" font-family="monospace" font-size="14" font-weight="700" fill="${cssToken('--bg')}">${label}</text>`
  const rows = [[12, 18], [18, 12], [24, 15]].map(([y, width]) => `<rect x="5" y="${y}" width="${width}" height="3" rx="1.5" fill="${cssToken('--cyan')}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${cssToken('--surface-hi')}"/>${rows}${badge}</svg>`

  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** The tab title and icon carry how many sessions need you, red when one waits on your answer, amber when they only went quiet. */
export function showAlertsOnTab(alertKinds: AlertKind[]) {
  const favicon = document.getElementById('favicon')
  const badgeToken = alertKinds.some(kind => kind !== 'quiet') ? '--red' : '--amber'

  document.title = alertKinds.length > 0 ? `(${alertKinds.length}) Sessions` : 'Sessions'
  if (favicon instanceof HTMLLinkElement) favicon.href = faviconUrl(alertKinds.length, badgeToken)
}
