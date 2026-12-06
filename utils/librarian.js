/**
 * Librarian request states and small helpers shared by the plugin, the store and the screens.
 * No app dependencies, so it can be imported anywhere (and tested on its own).
 */

/** States that change on their own within minutes: worth polling while they're on screen */
export const ACTIVE = ['searching', 'downloading', 'processing', 'adding']
/** Still being worked on (not_found: the server looks again every few hours) */
export const OPEN = [...ACTIVE, 'not_found']
/** Finished one way or another */
export const DONE = ['ready', 'cancelled', 'missing']
/** Search-result states where "Get" makes sense */
export const GETTABLE = ['available', 'requested_by_someone', 'cancelled', 'missing']

export const STATE_TEXT = {
  available: 'Not in your library',
  owned: 'In your library',
  requested: 'Requested',
  requested_by_someone: 'Someone else asked for this too',
  searching: 'Looking for a download…',
  not_found: 'Still looking',
  downloading: 'Downloading',
  processing: 'Finishing the download…',
  adding: 'Adding to your library…',
  ready: 'Ready to listen',
  cancelled: 'Cancelled',
  missing: 'Missing'
}

/** Short labels for the state chip on search results */
export const CHIP_TEXT = {
  requested: 'Requested',
  searching: 'Searching',
  not_found: 'Still looking',
  processing: 'Finishing',
  adding: 'Adding'
}

/** Server timestamps (epoch seconds, milliseconds or ISO text) as milliseconds; 0 when missing */
export function toMs(t) {
  if (t == null || t === '') return 0
  if (typeof t === 'number') return t < 1e12 ? t * 1000 : t
  const n = Number(t)
  if (!isNaN(n)) return toMs(n)
  const d = Date.parse(t)
  return isNaN(d) ? 0 : d
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date */
export function ago(t, now = Date.now()) {
  const ms = toMs(t)
  if (!ms) return ''
  const s = Math.max(0, (now - ms) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  const days = Math.floor(s / 86400)
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' })
}

/** Newest first, by when a request finished or last changed */
export function byNewest(a, b) {
  return toMs(b.closed || b.updated || b.created) - toMs(a.closed || a.updated || a.created)
}

/** "Author · Series #3 · 2021" */
export function bookLine(b = {}) {
  const series = b.series ? `${b.series}${b.series_num !== '' && b.series_num != null ? ' #' + b.series_num : ''}` : ''
  return [b.author, series, b.year].filter(Boolean).join(' · ')
}

/** Download progress 0–100, whole numbers */
export function percent(p) {
  const n = Number(p)
  return isNaN(n) ? 0 : Math.max(0, Math.min(100, Math.round(n)))
}

/* ----- Cover placeholders: a cloth color and the title's initials while the image loads (or when there's none) ----- */

export const CLOTH = ['#2D5E52', '#3B4E6B', '#6B3B3B', '#4E5D2C', '#5B4A6E', '#2F4F5F', '#6A5230']

export function hashStr(s) {
  let x = 2166136261
  for (const c of String(s || '')) {
    x ^= c.codePointAt(0)
    x = Math.imul(x, 16777619)
  }
  return x >>> 0
}

export function initials(title) {
  const words = String(title || '')
    .replace(/^(the|a|an)\s+/i, '')
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
  return words
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
}
