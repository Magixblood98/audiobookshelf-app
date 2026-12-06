import { ACTIVE, DONE, byNewest } from '@/utils/librarian'

/** Librarian (plugins/librarian.js): what the server last told us, kept while you move around the app */
export const state = () => ({
  health: null, // GET /health
  online: null, // false: the last call couldn't reach the server
  me: null, // GET /me: user, notifications, counts
  search: { query: '', results: null },
  open: null, // my open requests
  done: null, // my recently finished requests
  follows: null
})

export const getters = {
  openCount: (state) => (state.open ? state.open.length : state.me?.counts?.open || 0),
  /** Searching, downloading or being added: shown in the app bar */
  activeCount: (state) => (state.open || []).filter((r) => ACTIVE.includes(r.state)).length,
  isAdmin: (state) => !!state.me?.user?.admin,
  /** My request by id, open or finished */
  request: (state) => (id) => (id && ((state.open || []).find((r) => r.id === id) || (state.done || []).find((r) => r.id === id))) || null,
  follow: (state) => (id) => (id && (state.follows || []).find((f) => f.id === id)) || null
}

export const mutations = {
  setHealth(state, health) {
    state.health = health
  },
  setOnline(state, online) {
    state.online = online
  },
  setMe(state, me) {
    state.me = me
  },
  setSearch(state, search) {
    state.search = search
  },
  /** Updates one search result in place (e.g. after "Get") */
  patchResult(state, { key, patch }) {
    const r = (state.search.results || []).find((x) => x.key === key)
    if (r) Object.assign(r, patch)
  },
  setOpen(state, open) {
    state.open = open
  },
  setDone(state, done) {
    state.done = done
  },
  /** Puts a request in the open or finished list, whichever its state says */
  upsertRequest(state, request) {
    const open = (state.open || []).filter((r) => r.id !== request.id)
    const done = (state.done || []).filter((r) => r.id !== request.id)
    if (DONE.includes(request.state)) {
      state.open = open
      state.done = [request, ...done].sort(byNewest)
    } else {
      const i = (state.open || []).findIndex((r) => r.id === request.id)
      if (i >= 0) open.splice(i, 0, request)
      else open.unshift(request)
      state.open = open
      if (state.done) state.done = done
    }
  },
  markCancelled(state, id) {
    const r = (state.open || []).find((x) => x.id === id)
    state.open = (state.open || []).filter((x) => x.id !== id)
    if (r) state.done = [{ ...r, state: 'cancelled', closed: Date.now() / 1000 }, ...(state.done || [])]
  },
  setFollows(state, follows) {
    state.follows = follows
  },
  upsertFollow(state, follow) {
    const list = (state.follows || []).filter((f) => f.id !== follow.id)
    const i = (state.follows || []).findIndex((f) => f.id === follow.id)
    if (i >= 0) list.splice(i, 0, follow)
    else list.unshift(follow)
    state.follows = list
  },
  removeFollow(state, id) {
    if (state.follows) state.follows = state.follows.filter((f) => f.id !== id)
  },
  /** Signed out or switched server: forget the last server's answers */
  reset(state) {
    Object.assign(state, { health: null, online: null, me: null, search: { query: '', results: null }, open: null, done: null, follows: null })
  }
}
