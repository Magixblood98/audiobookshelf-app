/**
 * Moving to a new server address (the Pi died and the desktop took over with a copy of its data).
 *
 * The app ties every download, its saved position and its not-yet-uploaded sessions to the server connection it was
 * downloaded from. A new address is a new connection, so the downloads look like another server's books: the book
 * page warns "linked to a different server" and their progress never syncs. This moves them over:
 * - plan(): for each download from another connection, find the same book on this server (the same item id when the
 *   server's data was copied over, otherwise title + author + length) and compare the phone's position with the
 *   server's. Books streamed on this phone whose last position (from the listening log) never reached this server
 *   are listed too.
 * - apply(plan): re-point the downloads (native), upload the positions picked to go to the server, upload saved
 *   sessions, then bring newer server positions into the downloads.
 */

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(unabridged\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Titles match when equal, or when one is the other plus a subtitle ("Title" vs "Title: A Novel") */
export function titlesMatch(a, b) {
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  if (x === y) return true
  const [short, long] = x.length < y.length ? [x, y] : [y, x]
  return short.length >= 4 && long.startsWith(short + ' ')
}

function authorsOverlap(a, b) {
  const words = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2))
  const x = words(a)
  const y = words(b)
  for (const w of x) if (y.has(w)) return true
  return false
}

/** How sure we are that a server item is this download. 0 = not it. */
export function matchScore(local, item) {
  const lm = local?.media?.metadata || {}
  const im = item?.media?.metadata || {}
  if (lm.asin && im.asin && lm.asin === im.asin) return 100
  if (lm.isbn && im.isbn && lm.isbn === im.isbn) return 100
  if (!titlesMatch(lm.title, im.title)) return 0
  let score = 50
  if (authorsOverlap(lm.authorName || (lm.authors || []).map((a) => a.name).join(' '), im.authorName || (im.authors || []).map((a) => a.name).join(' '))) score += 30
  const ld = local?.media?.duration || 0
  const id = item?.media?.duration || 0
  if (ld && id && Math.abs(ld - id) / Math.max(ld, id) < 0.03) score += 20
  return score >= 70 ? score : 0
}

/**
 * Which side has the newer position. 'phone' means upload the phone's, 'server' means the download should take the
 * server's, 'same' means nothing to do, 'none' means the phone has nothing for this book.
 * Small differences (a few seconds, clocks a minute apart) count as the same.
 */
export function compare(phone, server, { minGap = 5, clockSlack = 0 } = {}) {
  if (!phone || (!phone.isFinished && !(phone.currentTime > 0))) return 'none'
  if (!server) return 'phone'
  const differs = !!phone.isFinished !== !!server.isFinished || Math.abs((phone.currentTime || 0) - (server.currentTime || 0)) > minGap
  if (!differs) return 'same'
  if (phone.lastUpdate > (server.lastUpdate || 0) + clockSlack) return 'phone'
  if ((server.lastUpdate || 0) > phone.lastUpdate) return 'server'
  return 'same'
}

class ServerMove {
  constructor({ store, $db, $nativeHttp }) {
    this.store = store
    this.db = $db
    this.http = $nativeHttp
    this.nudged = new Set()
  }

  get config() {
    return this.store.state.user.serverConnectionConfig
  }

  get userId() {
    return this.store.state.user.user?.id
  }

  async get(url, timeoutMs = 15000) {
    return Promise.race([this.http.get(url, { connectTimeout: Math.min(timeoutMs, 10000), readTimeout: timeoutMs }), new Promise((_, reject) => setTimeout(() => reject(new Error('The server didn’t answer')), timeoutMs + 1000))])
  }

  /** null when the server has nothing (404), throws when it can't be reached */
  async getOrNull(url) {
    try {
      return await this.get(url)
    } catch (error) {
      if (/not found|404/i.test(error?.message || '')) return null
      throw error
    }
  }

  /** Downloads that still belong to another server connection */
  async otherServerDownloads() {
    if (!this.config) return []
    const items = (await this.db.getLocalLibraryItems()) || []
    return items.filter((i) => i.serverConnectionConfigId && i.serverConnectionConfigId !== this.config.id)
  }

  /** Once per connection per app run: say so if downloads are still tied to an old server */
  async nudge(onClick) {
    const cfg = this.config
    if (!cfg || this.nudged.has(cfg.id)) return
    this.nudged.add(cfg.id)
    try {
      const others = await this.otherServerDownloads()
      if (others.length) onClick(others)
    } catch (error) {
      console.error('[ServerMove] nudge failed', error)
    }
  }

  async findOnServer(local, libraries) {
    // The server's data was copied from the old one: same item id
    if (local.libraryItemId) {
      const item = await this.getOrNull(`/api/items/${local.libraryItemId}?expanded=1`)
      if (item?.id && (titlesMatch(item.media?.metadata?.title, local.media?.metadata?.title) || matchScore(local, item))) return { item, how: 'same' }
    }
    if (local.mediaType !== 'book') return null // podcast episodes can't be matched safely by title
    const title = local.media?.metadata?.title
    if (!title) return null
    let best = null
    let tie = false
    for (const lib of libraries.filter((l) => l.mediaType === 'book')) {
      const res = await this.get(`/api/libraries/${lib.id}/search?q=${encodeURIComponent(title)}&limit=12`)
      for (const r of res?.book || []) {
        const score = matchScore(local, r.libraryItem)
        if (!score) continue
        if (!best || score > best.score) {
          best = { item: r.libraryItem, score }
          tie = false
        } else if (score === best.score && r.libraryItem.id !== best.item.id) {
          tie = true
        }
      }
    }
    if (!best || tie) return null
    return { item: best.item, how: 'title' }
  }

  /**
   * Works out what moving would do. onStep(done, total) reports progress.
   * Returns { downloads: [row], streams: [row], oldAddresses: [string] }
   */
  async plan(onStep = () => {}) {
    if (!this.config || !this.userId) throw new Error('Connect to the server first')
    const libsRes = await this.get('/api/libraries')
    const libraries = libsRes?.libraries || libsRes || []
    const locals = await this.otherServerDownloads()
    const allProgress = (await this.db.getAllLocalMediaProgress()) || []
    const log = this.store.state.listening?.log || []
    const total = locals.length + 1
    const downloads = []
    let done = 0
    for (const local of locals) {
      const meta = local.media?.metadata || {}
      const row = {
        kind: 'download',
        localLibraryItemId: local.id,
        title: meta.title || 'Untitled',
        author: meta.authorName || '',
        oldAddress: local.serverAddress,
        isPodcast: local.mediaType === 'podcast',
        newItemId: null,
        how: null,
        missingOnServer: false,
        phone: null,
        server: null,
        direction: 'none',
        usePhone: false
      }
      try {
        const found = await this.findOnServer(local, libraries)
        if (found) {
          row.newItemId = found.item.id
          row.how = found.how
          row.missingOnServer = !!found.item.isMissing
          if (!row.isPodcast) {
            const lp = allProgress.find((p) => p.localLibraryItemId === local.id && !p.localEpisodeId)
            row.phone = lp ? { currentTime: lp.currentTime, progress: lp.progress, isFinished: lp.isFinished, lastUpdate: lp.lastUpdate, duration: lp.duration || local.media?.duration || 0, finishedAt: lp.finishedAt } : null
            row.server = await this.getOrNull(`/api/me/progress/${found.item.id}`)
            row.direction = compare(row.phone, row.server)
            row.usePhone = row.direction === 'phone'
          }
        }
      } catch (error) {
        row.error = error.message || String(error)
      }
      downloads.push(row)
      onStep(++done, total)
    }

    // Streamed on this phone: the newest log entry per book, if this server never heard of it
    const downloadIds = new Set(downloads.map((d) => d.newItemId).filter(Boolean))
    const latest = {}
    for (const e of log) {
      if (e.method !== 'stream' || !e.itemId || downloadIds.has(e.itemId)) continue
      if (!latest[e.itemId] || e.lastAt > latest[e.itemId].lastAt) latest[e.itemId] = e
    }
    const streams = []
    for (const e of Object.values(latest)) {
      const item = await this.getOrNull(`/api/items/${e.itemId}?expanded=1`).catch(() => null)
      if (!item?.id) continue
      const server = await this.getOrNull(`/api/me/progress/${e.itemId}`).catch(() => undefined)
      if (server === undefined) continue
      const duration = item.media?.duration || server?.duration || 0
      const phone = { currentTime: e.endPos || 0, progress: duration ? Math.min(1, (e.endPos || 0) / duration) : 0, isFinished: false, lastUpdate: e.lastAt, duration }
      // The log's clock and the server's sync can be a little apart; only count clear gaps
      const direction = compare(phone, server, { minGap: 60, clockSlack: 120000 })
      if (direction !== 'phone') continue
      streams.push({ kind: 'stream', itemId: e.itemId, title: e.title, author: e.author, phone, server, direction, usePhone: true, missingOnServer: !!item.isMissing })
    }
    onStep(total, total)
    const oldAddresses = [...new Set(locals.map((l) => l.serverAddress).filter(Boolean))]
    return { downloads, streams, oldAddresses }
  }

  /** Puts a position on the server, minding the server's finished/unfinished rules */
  async pushPosition(itemId, phone, server) {
    const url = `/api/me/progress/${itemId}`
    if (phone.isFinished) {
      if (!server?.isFinished) await this.http.patch(url, { isFinished: true, finishedAt: phone.finishedAt || Date.now(), duration: phone.duration || undefined })
      return
    }
    // Un-finishing resets the server's position to 0, so do that first and then set the position
    if (server?.isFinished) await this.http.patch(url, { isFinished: false })
    await this.http.patch(url, { currentTime: phone.currentTime, progress: phone.progress, duration: phone.duration || undefined })
  }

  /** Does the move. Returns { moved, uploaded, failed: [{ title, error }], pulled } */
  async apply(plan) {
    const toMove = plan.downloads.filter((d) => d.newItemId)
    const failed = []
    let moved = { items: 0, progress: 0, sessions: 0 }
    if (toMove.length) {
      const res = await this.db.relinkLocalLibraryItems(toMove.map((d) => ({ localLibraryItemId: d.localLibraryItemId, libraryItemId: d.newItemId })))
      if (res?.error) throw new Error(res.error)
      moved = res || moved
    }
    let uploaded = 0
    const uploads = [...toMove.filter((d) => d.usePhone && d.phone), ...plan.streams.filter((s) => s.usePhone)]
    for (const row of uploads) {
      try {
        await this.pushPosition(row.newItemId || row.itemId, row.phone, row.server)
        uploaded++
      } catch (error) {
        failed.push({ title: row.title, error: error.message || String(error) })
      }
    }
    // Saved sessions now belong to this server: upload them, then take newer server positions into downloads
    let pulled = []
    if (this.store.state.user.serverConnectionConfig) {
      try {
        await this.db.syncLocalSessionsWithServer(false)
      } catch (error) {
        console.error('[ServerMove] session upload failed', error)
      }
      // Downloads where the server was ahead: bring its position in
      const all = (await this.db.getAllLocalMediaProgress()) || []
      for (const row of toMove.filter((d) => d.direction === 'server' && d.server)) {
        const local = all.find((p) => p.localLibraryItemId === row.localLibraryItemId && !p.localEpisodeId)
        if (!local) continue
        const updated = await this.db.syncServerMediaProgressWithLocalMediaProgress({ localMediaProgressId: local.id, mediaProgress: row.server }).catch(() => null)
        if (updated?.id) pulled.push(row.title)
      }
      await this.store.dispatch('globals/loadLocalMediaProgress')
    }
    return { moved, uploaded, failed, pulled }
  }
}

export default function ({ store, $db, $nativeHttp }, inject) {
  inject('serverMove', new ServerMove({ store, $db, $nativeHttp }))
}
