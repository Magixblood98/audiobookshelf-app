import { CapacitorHttp } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { Dialog } from '@capacitor/dialog'
import { AppLinks } from '@/plugins/capacitor/AppLinks'
import { DONE, byNewest } from '@/utils/librarian'

/**
 * Librarian: find audiobooks that aren't in the library yet, request them, follow a series or author, and hear
 * when a book is ready. It talks to the Librarian API that runs with Audiobookshelf on the same server
 * (<server address>/librarian/v1) using the same sign-in: the server address and access token come from the
 * app's current server connection and are never stored separately.
 */

const BASE = '/librarian/v1'

/** "Ready to listen" notifications open the book in this app; the server fills in {library_item_id} */
export const CLICK_TEMPLATE = 'absseries://item/{library_item_id}'
const LINK_RE = /^absseries:\/\/item\/([^/?#]+)/i

/** The ntfy app delivers the notifications (see the Notifications screen) */
export const NTFY_PACKAGE = 'io.heckel.ntfy'

export class LibrarianError extends Error {
  constructor(message, { status = 0, offline = false } = {}) {
    super(message)
    this.status = status
    this.offline = offline
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseBody(data) {
  if (typeof data !== 'string') return data
  const s = data.trim()
  if (!s.startsWith('{') && !s.startsWith('[')) return data
  try {
    return JSON.parse(s)
  } catch (error) {
    return data
  }
}

/** The server's {"error": "..."} message, else something readable */
function errorMessage(res) {
  const data = parseBody(res.data)
  if (data && typeof data === 'object' && data.error) return String(data.error)
  if (typeof data === 'string' && data.trim() && data.length < 200 && !data.includes('<')) return data.trim()
  if (res.status === 404) return 'Not found on your server'
  if (res.status >= 500) return `Your server had a problem (HTTP ${res.status})`
  return `HTTP ${res.status}`
}

/** Some answers may wrap the object ({ request: {...} }); take either */
const unwrap = (res, key) => (res && typeof res[key] === 'object' && res[key] ? res[key] : res)

class Librarian {
  constructor({ store, app }) {
    this.store = store
    this.app = app
    this.reauthing = null
    this.refreshing = null
    this.uiReady = false
    this.pendingLink = null
    this.announced = new Set()
  }

  get http() {
    return this.app.$nativeHttp
  }

  get eventBus() {
    return this.app.$eventBus
  }

  get config() {
    return this.store.state.user.serverConnectionConfig
  }

  get token() {
    return this.store.getters['user/getToken']
  }

  /** Signed in this session. The app only learns the user once it has reached the server. */
  get signedIn() {
    return !!this.store.state.user.user && !!this.config?.address
  }

  /** Cover image URL: absolute ones as they are, the Librarian's own (/librarian/v1/covers/…) with the token */
  coverUrl(cover) {
    if (!cover || typeof cover !== 'string') return null
    if (/^https?:\/\//i.test(cover)) return cover
    if (!cover.startsWith('/') || !this.config?.address) return null
    const token = this.token
    return `${this.config.address}${cover}${token ? (cover.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token) : ''}`
  }

  /* ----- HTTP ----- */

  async send(method, path, body, { timeout = 20000, auth = true } = {}) {
    const address = this.config?.address
    if (!address) throw new LibrarianError('Not connected to your server', { offline: true })
    const token = this.token
    const headers = { Accept: 'application/json' }
    if (auth && token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let timer
    try {
      const res = await Promise.race([
        CapacitorHttp.request({ method, url: address + BASE + path, headers, data: body, connectTimeout: Math.min(timeout, 8000), readTimeout: timeout }),
        new Promise((resolve, reject) => (timer = setTimeout(() => reject(new Error('Timed out')), timeout + 2000)))
      ])
      return { res, token }
    } catch (error) {
      console.error(`[Librarian] ${method} ${path} failed:`, error?.message || error)
      throw new LibrarianError('Can’t reach your server', { offline: true })
    } finally {
      clearTimeout(timer)
    }
  }

  /** Calls the Librarian API. Throws LibrarianError: offline = couldn't reach the server, else the server's message. */
  async api(method, path, body, opts = {}) {
    try {
      let { res, token } = await this.send(method, path, body, opts)
      if (res.status === 401 && opts.auth !== false) {
        await this.reauth(token)
        ;({ res } = await this.send(method, path, body, opts))
        if (res.status === 401) throw new LibrarianError('The Librarian didn’t accept your sign-in. Try signing out and back in.', { status: 401 })
      }
      this.setOnline(true)
      if (res.status >= 400) throw new LibrarianError(errorMessage(res), { status: res.status })
      const data = parseBody(res.data)
      // An older server answers unknown paths with the web app's page
      if (typeof data === 'string' && data.trim().startsWith('<')) throw new LibrarianError('Your server doesn’t have the Librarian', { status: 404 })
      return data
    } catch (error) {
      if (error?.offline) this.setOnline(false)
      throw error
    }
  }

  /**
   * The server turned our token down (401). Do what the rest of the app does: refresh the access token, or go
   * back to sign-in if that fails. Asking Audiobookshelf itself through the app's HTTP layer does exactly that
   * (refresh, retry, sign out only if the refresh fails). If Audiobookshelf accepts the token as it is, the
   * problem is the Librarian's and you stay signed in. Calls that fail together share one refresh.
   */
  reauth(failedToken) {
    if (this.token && this.token !== failedToken) return Promise.resolve() // another call already refreshed it
    if (!this.reauthing) {
      this.reauthing = this.http
        .get('/api/libraries', { connectTimeout: 8000, readTimeout: 15000 })
        .then(() => {})
        .catch((error) => {
          console.error('[Librarian] Couldn’t refresh the sign-in', error)
          throw new LibrarianError(this.signedIn ? 'Couldn’t refresh your sign-in. Check your connection and try again.' : 'Your sign-in expired. Sign in again.', { status: 401 })
        })
        .finally(() => (this.reauthing = null))
    }
    return this.reauthing
  }

  setOnline(online) {
    if (this.store.state.librarian.online !== online) this.store.commit('librarian/setOnline', online)
  }

  /* ----- Server and account ----- */

  /** No sign-in needed. librarian=false means finding books is paused on the server; listening is unaffected. */
  async loadHealth() {
    const health = await this.api('GET', '/health', undefined, { auth: false, timeout: 8000 })
    this.store.commit('librarian/setHealth', health)
    return health
  }

  async loadMe() {
    const me = await this.api('GET', '/me')
    this.store.commit('librarian/setMe', me)
    return me
  }

  /** Any of enabled, on_ready, on_not_found, on_failed (true/false), click_template, rotate_topic: true */
  async saveNotifications(patch) {
    const me = await this.api('PUT', '/me/notifications', patch)
    if (me?.notifications) this.store.commit('librarian/setMe', me)
    return me
  }

  sendTestNotification(libraryItemId) {
    return this.api('POST', '/me/notifications/test', libraryItemId ? { library_item_id: libraryItemId } : {})
  }

  /* ----- Finding and requesting ----- */

  search(query) {
    return this.api('GET', `/search?q=${encodeURIComponent(query)}`, undefined, { timeout: 30000 })
  }

  /** "Get": sends the result's _book exactly as received. Returns the new request, or { state: 'owned', library_item_id }. */
  async request(result) {
    const res = unwrap(await this.api('POST', '/requests', { book: result._book }), 'request')
    if (res?.id) this.store.commit('librarian/upsertRequest', res)
    return res
  }

  /**
   * Reloads my open requests. Requests that left the list since last time are looked up, so the finished list
   * stays current and the app can say when one became ready while it was open.
   */
  refreshOpen() {
    if (!this.refreshing) this.refreshing = this.doRefreshOpen().finally(() => (this.refreshing = null))
    return this.refreshing
  }

  async doRefreshOpen() {
    const before = this.store.state.librarian.open
    const list = (await this.api('GET', '/requests?status=open'))?.requests || []
    const open = list.filter((r) => !DONE.includes(r.state))
    const finished = list.filter((r) => DONE.includes(r.state))
    this.store.commit('librarian/setOpen', open)
    for (const old of before || []) {
      if (open.some((r) => r.id === old.id) || finished.some((r) => r.id === old.id)) continue
      const r = await this.getRequest(old.id).catch(() => null)
      if (r?.id) finished.push(r)
    }
    for (const r of finished) {
      this.store.commit('librarian/upsertRequest', r)
      if (r.state === 'ready' && before && before.some((b) => b.id === r.id)) this.announceReady(r)
    }
    return open
  }

  async getRequest(id) {
    return unwrap(await this.api('GET', `/requests/${encodeURIComponent(id)}`), 'request')
  }

  async loadDone() {
    const list = ((await this.api('GET', '/requests?status=done'))?.requests || []).slice().sort(byNewest).slice(0, 50)
    this.store.commit('librarian/setDone', list)
    return list
  }

  /** Admins: everyone's requests, open and recently finished */
  async loadEveryone() {
    const [open, done] = await Promise.all([this.api('GET', '/requests?status=open&all=1'), this.api('GET', '/requests?status=done&all=1')])
    const openList = open?.requests || []
    return {
      open: openList.filter((r) => !DONE.includes(r.state)),
      done: [...openList.filter((r) => DONE.includes(r.state)), ...(done?.requests || [])].sort(byNewest).slice(0, 50)
    }
  }

  async retry(id) {
    const res = unwrap(await this.api('POST', `/requests/${encodeURIComponent(id)}/retry`), 'request')
    if (res?.id && this.isMine(res)) this.store.commit('librarian/upsertRequest', res)
    return res
  }

  async cancel(id) {
    const res = unwrap(await this.api('DELETE', `/requests/${encodeURIComponent(id)}`), 'request')
    if (!res?.id || !res.state) this.store.commit('librarian/markCancelled', id)
    else if (this.isMine(res)) this.store.commit('librarian/upsertRequest', res)
    return res
  }

  /** Admins can act on other people's requests; only mine go in my lists */
  isMine(request) {
    const me = this.store.state.user.user?.id
    return !request.user?.id || !me || request.user.id === me
  }

  announceReady(request) {
    if (this.announced.has(request.id)) return
    this.announced.add(request.id)
    this.eventBus.$emit('librarian-ready', request)
  }

  /* ----- Following ----- */

  /** { author, series, author_follow, series_follow } for a book in the library */
  itemFollow(libraryItemId) {
    return this.api('GET', `/items/${encodeURIComponent(libraryItemId)}/follow`)
  }

  async loadFollows() {
    const follows = (await this.api('GET', '/follows'))?.follows || []
    this.store.commit('librarian/setFollows', follows)
    return follows
  }

  /** { library_item_id, scope: 'series' | 'author' } or { scope: 'series', author, series } */
  async follow(body) {
    const f = unwrap(await this.api('POST', '/follows', body), 'follow')
    if (f?.id) this.store.commit('librarian/upsertFollow', f)
    return f
  }

  async unfollow(id) {
    await this.api('DELETE', `/follows/${encodeURIComponent(id)}`)
    this.store.commit('librarian/removeFollow', id)
  }

  async checkFollow(id) {
    const f = unwrap(await this.api('POST', `/follows/${encodeURIComponent(id)}/check`), 'follow')
    if (f?.id) this.store.commit('librarian/upsertFollow', f)
    return f
  }

  /* ----- Opening books, also from notification links ----- */

  openBook(libraryItemId) {
    if (!libraryItemId) return
    const to = `/item/${libraryItemId}`
    const router = this.app.router
    if (router.currentRoute?.path === to) return
    const p = router.push(to)
    if (p?.catch) p.catch(() => {})
  }

  /** absseries://item/<id> (from tapping a "Ready to listen" notification): opens the book. Null when the link isn't ours. */
  handleUrl(url) {
    const m = LINK_RE.exec(url || '')
    if (!m) return null
    return this.openFromLink(decodeURIComponent(m[1]))
  }

  /** The app has finished starting up (signed in, or found it can't reach the server yet) */
  setUiReady() {
    if (this.uiReady) return null
    this.uiReady = true
    const id = this.pendingLink
    this.pendingLink = null
    return id ? this.openFromLink(id) : null
  }

  async openFromLink(libraryItemId) {
    if (!this.uiReady) {
      this.pendingLink = libraryItemId
      return
    }
    if (this.signedIn && (this.store.state.socketConnected || (await this.reachable()))) return this.openBook(libraryItemId)
    // Can't reach the server, usually because Tailscale is off: ask before turning it on
    const status = this.app.$tailscale ? await this.app.$tailscale.refresh() : { installed: false }
    if (status.installed && !status.connected) {
      const { value } = await Dialog.confirm({
        title: 'Open the audiobook?',
        message: 'Your server is reached through Tailscale, which is off. Turn it on to open the book?',
        okButtonTitle: 'Turn on',
        cancelButtonTitle: 'Not now'
      })
      if (!value) return
    }
    await this.reconnect({ turnOnTailscale: true })
    this.openBook(libraryItemId)
  }

  async reachable() {
    try {
      await this.loadHealth()
      return true
    } catch (error) {
      return false
    }
  }

  /** Gets the server back: turns Tailscale on if asked and it's off, then lets the app sign in if it never got to */
  async reconnect({ turnOnTailscale = false } = {}) {
    const ts = this.app.$tailscale
    if (turnOnTailscale && ts) {
      const s = await ts.refresh()
      if (s.installed && !s.connected && !(await ts.turnOn())) throw new LibrarianError('Tailscale didn’t connect. Open the Tailscale app to check it’s signed in.', { offline: true })
    }
    if (!this.signedIn) {
      this.eventBus.$emit('attempt-connection')
      for (let i = 0; i < 30 && !this.signedIn; i++) await sleep(500)
      if (!this.signedIn) throw new LibrarianError('Still can’t reach your server.', { offline: true })
    }
    // A fresh tunnel can take a moment to carry traffic
    for (let i = 0; ; i++) {
      try {
        return await this.loadHealth()
      } catch (error) {
        if (!error.offline || i >= 2) throw error
        await sleep(1500)
      }
    }
  }

  /* ----- Notifications (delivered by the ntfy app) ----- */

  /** ntfy://<host>/<topic>?display=Audiobooks opens the ntfy app on its subscribe screen for this feed */
  ntfyLink(n = this.store.state.librarian.me?.notifications) {
    if (!n?.ntfy_topic) return null
    let host = 'ntfy.sh'
    let secure = true
    try {
      const u = new URL(n.ntfy_server || n.subscribe_url)
      host = u.host
      secure = u.protocol !== 'http:'
    } catch (error) {}
    return `ntfy://${host}/${encodeURIComponent(n.ntfy_topic)}?display=Audiobooks${secure ? '' : '&secure=false'}`
  }

  async ntfyInstalled() {
    try {
      return !!(await AppLinks.isInstalled({ package: NTFY_PACKAGE })).installed
    } catch (error) {
      return false
    }
  }

  /** Notifications on, and tapping one opens the book in this app */
  async prepareNotifications() {
    const n = this.store.state.librarian.me?.notifications || (await this.loadMe()).notifications
    const patch = {}
    if (!n.enabled) patch.enabled = true
    if (n.click_template !== CLICK_TEMPLATE) patch.click_template = CLICK_TEMPLATE
    return Object.keys(patch).length ? (await this.saveNotifications(patch)).notifications : n
  }

  /** Opens ntfy on the subscribe screen for my feed, or the Play Store when ntfy isn't installed. Returns 'opened' or 'install'. */
  async subscribeInNtfy() {
    const link = this.ntfyLink(await this.prepareNotifications())
    if (!link) throw new LibrarianError('Your server didn’t send a notification feed')
    if ((await AppLinks.open({ url: link })).opened) return 'opened'
    await this.installNtfy()
    return 'install'
  }

  async installNtfy() {
    if ((await AppLinks.open({ url: `market://details?id=${NTFY_PACKAGE}` })).opened) return
    await Browser.open({ url: `https://play.google.com/store/apps/details?id=${NTFY_PACKAGE}` })
  }
}

export default function ({ store, app }, inject) {
  inject('librarian', new Librarian({ store, app }))
}
