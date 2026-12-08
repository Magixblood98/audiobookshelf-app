import { CapacitorHttp } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

/**
 * Series completion + requests.
 * Full series lists come from the Audible catalog (same source the ABS server uses for metadata).
 * Requests go through Prowlarr: search -> grab sends the release to Prowlarr's download client.
 * A book counts as "requested" when it shows up in Prowlarr's grab history or was requested from this app.
 * CapacitorHttp is used directly so requests are made natively (no CORS issues with Prowlarr/Audible).
 */

const CONFIG_KEY = 'seriesRequestsConfig'
const LOCAL_REQUESTS_KEY = 'seriesRequestsLocal'

export const AUDIBLE_REGIONS = {
  us: 'com',
  ca: 'ca',
  uk: 'co.uk',
  au: 'com.au',
  in: 'in',
  de: 'de',
  fr: 'fr',
  it: 'it',
  es: 'es',
  jp: 'co.jp'
}

// Newznab categories: 3000 Audio, 3030 Audio/Audiobook
const PROWLARR_CATEGORIES = [3000, 3030]

const DEFAULT_CONFIG = {
  prowlarrUrl: '',
  prowlarrApiKey: '',
  audibleRegion: 'us'
}

export async function getConfig() {
  try {
    const obj = (await Preferences.get({ key: CONFIG_KEY })) || {}
    return { ...DEFAULT_CONFIG, ...(obj.value ? JSON.parse(obj.value) : {}) }
  } catch (error) {
    console.error('[SeriesRequests] Failed to get config', error)
    return { ...DEFAULT_CONFIG }
  }
}

export async function saveConfig(config) {
  await Preferences.set({ key: CONFIG_KEY, value: JSON.stringify({ ...DEFAULT_CONFIG, ...config }) })
}

export function isProwlarrConfigured(config) {
  return !!(config && config.prowlarrUrl && config.prowlarrApiKey)
}

async function getLocalRequests() {
  try {
    const obj = (await Preferences.get({ key: LOCAL_REQUESTS_KEY })) || {}
    return obj.value ? JSON.parse(obj.value) : {}
  } catch (error) {
    console.error('[SeriesRequests] Failed to get local requests', error)
    return {}
  }
}

async function addLocalRequest(book, release) {
  const requests = await getLocalRequests()
  requests[book.asin] = {
    title: book.title,
    releaseTitle: release.title,
    date: new Date().toISOString()
  }
  await Preferences.set({ key: LOCAL_REQUESTS_KEY, value: JSON.stringify(requests) })
}

async function request(method, url, { headers = {}, data, params } = {}) {
  const res = await CapacitorHttp.request({ method, url, headers, data, params, connectTimeout: 15000, readTimeout: 60000 })
  let body = res.data
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      // leave as string
    }
  }
  if (res.status >= 400 || res.status === 0) {
    let message = `HTTP ${res.status}`
    if (Array.isArray(body) && body[0]?.errorMessage) message = body[0].errorMessage
    else if (body?.message) message = body.message
    else if (typeof body === 'string' && body.length < 200) message = body
    const error = new Error(message)
    error.status = res.status
    throw error
  }
  return body
}

/* ---------------- Title matching ---------------- */

export function normalizeTitle(title, keepBrackets = false) {
  let t = (title || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  if (!keepBrackets) t = t.replace(/\(.*?\)|\[.*?\]/g, ' ')
  return t
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Drop series noise Audible adds to titles: ", Book 2", "(Full-Cast Edition)", ": A Novel" */
export function cleanTitle(title) {
  return (title || '')
    .replace(/\s*\((?:[^)]*\b(?:edition|unabridged|dramatized|dramatised|book \d+)\b[^)]*)\)/gi, '')
    .replace(/[,:]?\s*(?:book|volume|vol\.?|part)\s*\d+(?:\.\d+)?\s*$/i, '')
    .replace(/:\s*a novel\s*$/i, '')
    .trim()
}

function titleWords(title) {
  return normalizeTitle(title).split(' ').filter(Boolean)
}

/**
 * True when titles are equal, or one is the other plus a prefix/suffix subtitle
 * (e.g. "Edgedancer" vs "Edgedancer: Stormlight 2.5", or "Human Insanity" vs "An Outcast in Another World: Human Insanity")
 */
export function titlesMatch(a, b) {
  const na = normalizeTitle(a)
  const nb = normalizeTitle(b)
  if (!na || !nb) return false
  if (na === nb) return true
  const [shorter, longer] = na.length < nb.length ? [na, nb] : [nb, na]
  if (shorter.length >= 4 && longer.startsWith(shorter + ' ')) return true
  if (shorter.length >= 5 && longer.endsWith(' ' + shorter)) return true
  return false
}

function authorsMatch(a, b) {
  const na = normalizeTitle(a)
  const nb = normalizeTitle(b)
  if (!na || !nb) return true
  if (na === nb || na.replace(/\s+/g, '') === nb.replace(/\s+/g, '')) return true
  const surname = authorSurname(b)
  if (surname && na.split(' ').includes(surname)) return true
  const compactA = na.replace(/\s+/g, '')
  const compactB = nb.replace(/\s+/g, '')
  return compactB.length >= 4 && (compactA.includes(compactB) || compactB.includes(compactA))
}

/** Extract a sequence number from an owned title like "An Outcast in Another World 3" or "Book 3" */
function inferredSequence(title, seriesName) {
  const nt = normalizeTitle(title)
  const ns = normalizeTitle(seriesName)
  if (ns && nt.startsWith(ns + ' ')) {
    const rest = nt.slice(ns.length).trim()
    const m = /^(?:book\s+|vol(?:ume)?\s+|part\s+)?(\d+(?:\.\d+)?)\b/.exec(rest)
    if (m) return m[1]
  }
  const m = /\b(?:book|vol(?:ume)?|part)\s+(\d+(?:\.\d+)?)\b/i.exec(title || '')
  return m ? m[1] : ''
}

function authorSurname(authorName) {
  const first = (authorName || '').split(/,|&| and /)[0]
  const words = normalizeTitle(first).split(' ').filter(Boolean)
  return words[words.length - 1] || ''
}

/** Does a release / history title look like it is this book? */
function releaseMatchesBook(releaseTitle, book, authorName) {
  const haystack = ` ${normalizeTitle(releaseTitle, true)} `
  const words = titleWords(book.title)
  if (!words.length) return false
  if (!words.every((w) => haystack.includes(` ${w} `))) return false
  // Short titles ("Oathbringer", "Dune") need the author too, to avoid false positives
  if (words.length <= 2) {
    const surname = authorSurname(authorName)
    if (surname && !haystack.includes(` ${surname} `)) return false
  }
  return true
}

/* ---------------- Audible ---------------- */

function audibleBase(region) {
  return `https://api.audible.${AUDIBLE_REGIONS[region] || 'com'}/1.0/catalog/products`
}

async function audibleProductsByAsin(region, asins) {
  const products = []
  for (let i = 0; i < asins.length; i += 40) {
    const chunk = asins.slice(i, i + 40)
    const res = await request('GET', audibleBase(region), {
      params: {
        asins: chunk.join(','),
        response_groups: 'product_desc,contributors,series,media,product_attrs',
        image_sizes: '500'
      }
    })
    products.push(...(res.products || []))
  }
  return products.filter((p) => p.title)
}

function findMatchingSeries(products, seriesName) {
  const allSeries = products.flatMap((p) => p.series || [])
  const target = normalizeTitle(seriesName)
  const tiers = [
    // Exact, including parentheticals, so "Harry Potter" doesn't pick "Harry Potter (Full-Cast Editions)"
    (s) => normalizeTitle(s.title, true) === normalizeTitle(seriesName, true),
    (s) => titlesMatch(s.title, seriesName),
    // Looser: one name contains the other ("Stormlight Archive" vs "The Stormlight Archive Series")
    (s) => {
      const n = normalizeTitle(s.title)
      return n && target && (n.includes(target) || target.includes(n))
    }
  ]
  for (const tier of tiers) {
    const match = allSeries.find(tier)
    if (match) return match.asin
  }
  return null
}

/**
 * Find the Audible series ASIN for an ABS series
 * @param {string} region
 * @param {string} seriesName
 * @param {{title:string, asin:string, authorName:string}[]} ownedBooks
 */
export async function findAudibleSeriesAsin(region, seriesName, ownedBooks) {
  const asins = ownedBooks.map((b) => b.asin).filter(Boolean).slice(0, 10)
  if (asins.length) {
    const products = await audibleProductsByAsin(region, asins)
    const seriesAsin = findMatchingSeries(products, seriesName)
    if (seriesAsin) return seriesAsin
  }

  const authorName = ownedBooks.find((b) => b.authorName)?.authorName || ''
  const searches = ownedBooks.slice(0, 3).map((b) => ({ title: b.title, author: authorName }))
  searches.push({ keywords: seriesName, author: authorName })
  for (const search of searches) {
    const params = { num_results: '20', response_groups: 'series', products_sort_by: 'Relevance' }
    if (search.title) params.title = search.title
    if (search.keywords) params.keywords = search.keywords
    if (search.author) params.author = search.author
    const res = await request('GET', audibleBase(region), { params }).catch((error) => {
      console.error('[SeriesRequests] Audible search failed', error)
      return null
    })
    const seriesAsin = res && findMatchingSeries(res.products || [], seriesName)
    if (seriesAsin) return seriesAsin
  }
  return null
}

/**
 * Get every book in an Audible series, one entry per title (duplicate editions removed), in series order
 */
export async function getAudibleSeriesBooks(region, seriesAsin) {
  const res = await request('GET', `${audibleBase(region)}/${seriesAsin}`, {
    params: { response_groups: 'relationships,product_desc' }
  })
  const children = (res.product?.relationships || []).filter((r) => r.relationship_type === 'series' && r.relationship_to_product === 'child')
  if (!children.length) return []

  const relByAsin = {}
  children.forEach((r) => (relByAsin[r.asin] = r))
  const products = await audibleProductsByAsin(
    region,
    children.map((r) => r.asin)
  )

  // Keep the most common language so foreign editions don't show up as separate books
  const langCounts = {}
  products.forEach((p) => (langCounts[p.language || ''] = (langCounts[p.language || ''] || 0) + 1))
  const mainLanguage = Object.keys(langCounts).sort((a, b) => langCounts[b] - langCounts[a])[0]

  // One entry per series position; editions with a different title (US/UK) become altTitles
  const byKey = {}
  for (const p of products) {
    if (mainLanguage && p.language && p.language !== mainLanguage) continue
    const rel = relByAsin[p.asin] || {}
    const book = {
      asin: p.asin,
      title: cleanTitle(p.title),
      subtitle: p.subtitle || '',
      sequence: rel.sequence || '',
      sort: Number(rel.sort) || 0,
      authorName: (p.authors || []).map((a) => a.name).join(', '),
      releaseDate: p.release_date || p.issue_date || null,
      cover: p.product_images?.['500'] || null,
      altTitles: []
    }
    const key = book.sequence ? `#${book.sequence}` : normalizeTitle(book.title)
    const existing = byKey[key]
    if (!existing) {
      byKey[key] = book
      continue
    }
    // Prefer the edition that is already released, then the earliest one (usually the original title)
    const replace = (isUpcoming(existing) && !isUpcoming(book)) || (!isUpcoming(book) && (book.releaseDate || '') < (existing.releaseDate || ''))
    const [keep, other] = replace ? [book, existing] : [existing, book]
    keep.altTitles = [...new Set([...existing.altTitles, other.title].filter((t) => normalizeTitle(t) !== normalizeTitle(keep.title)))]
    if (!keep.cover) keep.cover = other.cover
    byKey[key] = keep
  }

  return Object.values(byKey).sort((a, b) => {
    const sa = parseFloat(a.sequence)
    const sb = parseFloat(b.sequence)
    if (!isNaN(sa) && !isNaN(sb) && sa !== sb) return sa - sb
    if (a.sort !== b.sort) return a.sort - b.sort
    return (a.releaseDate || '').localeCompare(b.releaseDate || '')
  })
}

export function isUpcoming(book) {
  return !!book.releaseDate && new Date(book.releaseDate) > new Date()
}

/* ---------------- Prowlarr ---------------- */

function prowlarrUrl(config, path) {
  return config.prowlarrUrl.trim().replace(/\/+$/, '') + path
}

function prowlarrHeaders(config) {
  return { 'X-Api-Key': config.prowlarrApiKey.trim(), 'Content-Type': 'application/json' }
}

export async function testProwlarr(config) {
  const status = await request('GET', prowlarrUrl(config, '/api/v1/system/status'), { headers: prowlarrHeaders(config) })
  const clients = await request('GET', prowlarrUrl(config, '/api/v1/downloadclient'), { headers: prowlarrHeaders(config) }).catch(() => [])
  return {
    version: status?.version || 'unknown',
    downloadClients: (clients || []).filter((c) => c.enable).map((c) => c.name)
  }
}

/** Titles of releases Prowlarr has grabbed (sent to a download client) */
export async function getProwlarrGrabHistory(config) {
  const res = await request('GET', prowlarrUrl(config, '/api/v1/history'), {
    headers: prowlarrHeaders(config),
    params: { page: '1', pageSize: '1000', sortKey: 'date', sortDirection: 'descending', eventType: '1' }
  })
  const records = res?.records || []
  return records
    .filter((r) => r.eventType === 'releaseGrabbed' || r.eventType === 1)
    .map((r) => {
      const data = r.data || {}
      const titles = Object.keys(data)
        .filter((k) => /title/i.test(k) && typeof data[k] === 'string')
        .map((k) => data[k])
      return { titles, date: r.date, successful: r.successful !== false }
    })
    .filter((r) => r.titles.length)
}

function scoreRelease(release, book, authorName) {
  if (!releaseMatchesBook(release.title, book, authorName)) return -1
  const t = ` ${normalizeTitle(release.title, true)} `
  // Ebooks are never what we want here
  if (/ (epub|mobi|azw3?|pdf|ebook|cbz|cbr) /.test(t)) return -1
  let score = 100
  const surname = authorSurname(authorName)
  if (surname && t.includes(` ${surname} `)) score += 50
  if ((release.categories || []).some((c) => c.id === 3030)) score += 20
  if (/ (m4b|mp3|audiobook|unabridged|audio) /.test(t)) score += 15
  if (/ abridged /.test(t)) score -= 40
  if (release.protocol === 'torrent') {
    if (!release.seeders) score -= 100
    else score += Math.min(release.seeders, 50)
  }
  return score
}

/**
 * Search Prowlarr for a book; returns matching releases best first (non-matching releases at the end with score -1)
 */
export async function searchProwlarr(config, book, authorName) {
  const query = `${authorSurname(authorName) ? authorName.split(/,|&| and /)[0].trim() + ' ' : ''}${cleanTitle(book.title).replace(/[()[\]:]/g, ' ').replace(/\s+/g, ' ').trim()}`
  const params = new URLSearchParams({ query, type: 'search', limit: '100' })
  PROWLARR_CATEGORIES.forEach((c) => params.append('categories', String(c)))
  const results = await request('GET', prowlarrUrl(config, `/api/v1/search?${params.toString()}`), { headers: prowlarrHeaders(config) })
  return (results || [])
    .map((r) => ({ ...r, score: scoreRelease(r, book, authorName) }))
    .sort((a, b) => b.score - a.score || (b.seeders || 0) - (a.seeders || 0))
}

/** Send a release to Prowlarr's download client and remember the request locally */
export async function grabRelease(config, release, book) {
  const { score, ...releaseResource } = release
  await request('POST', prowlarrUrl(config, '/api/v1/search'), {
    headers: prowlarrHeaders(config),
    data: releaseResource
  })
  await addLocalRequest(book, release)
}

/* ---------------- Series status ---------------- */

/**
 * Compare a full series against the books in the library.
 * @returns {Promise<{books: object[], counts: {total:number, owned:number, missing:number, requested:number, upcoming:number}, historyError: string|null}>}
 */
export async function buildSeriesStatus(config, seriesBooks, ownedBooks, authorName, { librarianRequests = null, seriesName = '' } = {}) {
  let history = []
  let historyError = null
  if (isProwlarrConfigured(config)) {
    try {
      history = await getProwlarrGrabHistory(config)
    } catch (error) {
      console.error('[SeriesRequests] Failed to load Prowlarr history', error)
      historyError = error.message || 'Failed to load Prowlarr history'
    }
  }
  const localRequests = await getLocalRequests()

  const enrichedOwned = ownedBooks.map((o) => ({
    ...o,
    seq: (o.sequence || '').trim() || inferredSequence(o.title, seriesName) || inferredSequence(o.subtitle, seriesName)
  }))

  const books = seriesBooks.map((book) => {
    const allTitles = [book.title, ...(book.altTitles || [])]
    const bookSeq = (book.sequence || '').trim()
    const ownedMatch = enrichedOwned.find(
      (o) =>
        (o.asin && o.asin === book.asin) ||
        allTitles.some((t) => titlesMatch(o.title, t) || (o.subtitle && titlesMatch(o.subtitle, t)) || (o.subtitle && normalizeTitle(t).length >= 6 && ` ${normalizeTitle(o.subtitle, true)} `.includes(` ${normalizeTitle(t)} `))) ||
        (bookSeq && o.seq && o.seq === bookSeq)
    )
    const owned = !!ownedMatch
    let status = 'missing'
    let requestedInfo = null
    const libReq = librarianRequests && findLibrarianRequest(librarianRequests, book, allTitles, seriesName)
    if (owned) {
      status = 'owned'
    } else if (isUpcoming(book)) {
      status = 'upcoming'
    } else if (libReq && libReq.state === 'ready') {
      // Brought in by Librarian (it may be filed under another series name in the library)
      status = 'owned'
      requestedInfo = { source: 'Librarian', state: 'ready', requestId: libReq.id }
    } else if (libReq && LIBRARIAN_OPEN.includes(libReq.state)) {
      status = 'requested'
      requestedInfo = { source: 'Librarian', state: libReq.state, progress: libReq.progress, requestId: libReq.id }
    }
    if (status === 'missing') {
      const grab = history.find((h) => h.titles.some((t) => allTitles.some((title) => releaseMatchesBook(t, { title }, authorName))))
      if (grab) {
        status = 'requested'
        requestedInfo = { source: 'Prowlarr', date: grab.date, title: grab.titles[0] }
      } else if (localRequests[book.asin]) {
        status = 'requested'
        requestedInfo = { source: 'This app', date: localRequests[book.asin].date, title: localRequests[book.asin].releaseTitle }
      }
    }
    return { ...book, status, requestedInfo, libraryItemId: ownedMatch?.id || (libReq?.state === 'ready' && libReq.library_item_id) || null, librarianRequestId: libReq?.id || null }
  })

  const counts = { total: 0, owned: 0, missing: 0, requested: 0, upcoming: 0 }
  books.forEach((b) => {
    counts[b.status]++
    if (b.status !== 'upcoming') counts.total++
  })
  return { books, counts, historyError }
}

/* ---------------- Librarian (runs with Audiobookshelf on the server, see plugins/librarian.js) ---------------- */

const LIBRARIAN_OPEN = ['searching', 'not_found', 'downloading', 'processing', 'adding']
const STATE_RANK = { ready: 5, adding: 4, processing: 4, downloading: 3, searching: 2, not_found: 1 }

/** My Librarian request for this book, if any: the one furthest along */
function findLibrarianRequest(requests, book, titles, seriesName = '') {
  const bookSeq = (book.sequence || '').trim()
  const matches = requests.filter((r) => {
    const rb = r.book
    if (!rb) return false
    if (book.asin && rb.asin && rb.asin === book.asin) return true
    if (titles.some((t) => titlesMatch(rb.title, t) || (rb.subtitle && titlesMatch(rb.subtitle, t)) || (rb.subtitle && titlesMatch(`${rb.title} ${rb.subtitle}`, t)))) return true
    if (seriesName && bookSeq && rb.series && titlesMatch(rb.series, seriesName) && String(rb.series_num || '').trim() === bookSeq) return true
    return false
  })
  return matches.sort((a, b) => (STATE_RANK[b.state] || 0) - (STATE_RANK[a.state] || 0))[0]
}

/**
 * Request the audiobook from Librarian: look up by ASIN or title/series+author, then "Get" the match.
 * Falls back to posting Audible metadata directly when search has no match.
 * Returns { state, requestId, libraryItemId }; state 'owned' when it turns out to be in the library already.
 */
export async function requestViaLibrarian(librarian, book, authorName, seriesName = '') {
  const firstAuthor = (authorName || book.authorName || '').split(/,|&| and /)[0].trim()
  const cleaned = cleanTitle(book.title)
  const titles = [...new Set([book.title, cleaned, ...(book.altTitles || [])].filter(Boolean))]
  const bookSeq = (book.sequence || '').trim()

  const queries = []
  if (book.asin) queries.push(book.asin)
  queries.push(`${cleaned} ${firstAuthor}`.trim())
  if (seriesName && !normalizeTitle(cleaned).includes(normalizeTitle(seriesName))) {
    queries.push(`${seriesName} ${cleaned} ${firstAuthor}`.trim())
  }
  const shortTitle = cleaned.split(':')[0].trim()
  if (shortTitle && shortTitle !== cleaned) queries.push(`${shortTitle} ${firstAuthor}`.trim())

  const uniqueQueries = [...new Set(queries.filter(Boolean))]
  let hit = null
  for (const q of uniqueQueries) {
    let res
    try {
      res = await librarian.search(q)
    } catch (error) {
      if (error.offline) throw error
      continue
    }
    const results = res?.results || []
    if (book.asin) {
      hit = results.find((r) => r.asin === book.asin || r._book?.asin === book.asin)
      if (hit) break
    }
    const byAuthor = results.filter((r) => authorsMatch(r.author, firstAuthor))
    hit =
      byAuthor.find((r) => titles.some((t) => titlesMatch(r.title, t))) ||
      byAuthor.find((r) => r.subtitle && titles.some((t) => titlesMatch(r.subtitle, t) || titlesMatch(`${r.title} ${r.subtitle}`, t))) ||
      (seriesName && bookSeq ? byAuthor.find((r) => r.series && titlesMatch(r.series, seriesName) && String(r.series_num || '').trim() === bookSeq) : null)
    if (hit) break
  }

  if (hit) {
    if (hit.state === 'owned' || hit.state === 'ready') return { state: 'owned', libraryItemId: hit.library_item_id }
    if (hit.state === 'requested' || LIBRARIAN_OPEN.includes(hit.state)) return { state: hit.state, requestId: hit.request_id }
    const r = await librarian.request(hit)
    if (r?.state === 'owned' || r?.state === 'ready') return { state: 'owned', libraryItemId: r.library_item_id }
    return { state: r?.state || 'searching', requestId: r?.id || null }
  }

  // Fallback: send Audible metadata directly so books absent from search can still be requested
  const year = book.releaseDate ? Number(String(book.releaseDate).slice(0, 4)) || null : null
  const fallbackBook = {
    title: cleaned || book.title,
    subtitle: book.subtitle || '',
    author: firstAuthor,
    author_name: firstAuthor,
    series: seriesName || '',
    series_num: bookSeq,
    year,
    cover: book.cover || '',
    cover_url: book.cover || '',
    asin: book.asin || ''
  }
  const r = await librarian.request({ _book: fallbackBook })
  if (r?.state === 'owned' || r?.state === 'ready') return { state: 'owned', libraryItemId: r.library_item_id }
  return { state: r?.state || 'searching', requestId: r?.id || null }
}
