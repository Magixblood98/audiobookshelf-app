<template>
  <librarian-page title="Find audiobooks" tab="find" :poll="hasActive" @poll="refreshRequests" @retry="retry">
    <div class="px-4 pt-3 pb-2">
      <form class="relative" role="search" @submit.prevent="searchNow">
        <span class="material-symbols absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none" aria-hidden="true">search</span>
        <input
          ref="input"
          v-model="query"
          type="search"
          enterkeyhint="search"
          class="lib-input lib-search"
          placeholder="Title, author or series"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          aria-label="Search for audiobooks"
        />
        <span v-if="searching" class="lib-spinner absolute right-3.5 top-1/2 -translate-y-1/2 lib-text-want" role="status" aria-label="Searching" />
        <button v-else-if="query" type="button" class="material-symbols absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-fg-muted" aria-label="Clear the search" @click="clear">close</button>
      </form>
    </div>

    <p v-if="error" class="mx-4 mt-1 px-3.5 py-2.5 abs-card text-sm text-error flex items-center justify-between gap-2">
      <span>{{ error }}</span>
      <button type="button" class="lib-btn small pill flex-none" @click="searchNow">Try again</button>
    </p>

    <!-- Skeleton shimmer while loading fresh results -->
    <div v-if="searching && (!showResults || !results.length)" class="px-4 mt-2 space-y-2.5">
      <div v-for="n in 4" :key="n" class="abs-card p-3 flex items-center gap-3">
        <div class="abs-skel flex-none" style="width: 46px; height: 68px" />
        <div class="flex-grow space-y-2">
          <div class="abs-skel h-4 w-3/4" />
          <div class="abs-skel h-3 w-1/2" />
          <div class="abs-skel h-3 w-1/3" />
        </div>
        <div class="abs-skel h-8 w-16 rounded-full flex-none" />
      </div>
    </div>

    <template v-else-if="showResults">
      <!-- Filter chips when there are results -->
      <div v-if="results.length > 1" class="abs-chips px-4 pt-1 pb-2.5">
        <button v-for="f in filters" :key="f.id" type="button" class="abs-pill" :class="{ on: filter === f.id }" @click="filter = f.id">
          <span>{{ f.label }}</span>
          <span class="opacity-65 text-xs">{{ f.count }}</span>
        </button>
      </div>

      <div v-if="filteredResults.length" class="px-4 space-y-2.5 mt-1">
        <librarian-result-row v-for="r in filteredResults" :key="r.key" :result="r" :busy="!!getting[r.key]" @get="get(r)" @inspect="inspect(r)" />
      </div>
      <div v-else-if="results.length && filter !== 'all'" class="px-6 py-10 text-center">
        <p class="text-sm text-fg-muted">No results match this filter.</p>
        <button type="button" class="lib-btn small pill mt-3" @click="filter = 'all'">Show all {{ results.length }}</button>
      </div>
      <div v-else-if="!searching" class="px-8 py-12 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3" style="background: var(--abs-surface-2)">
          <span class="material-symbols text-3xl text-fg-muted" aria-hidden="true">search_off</span>
        </div>
        <h2 class="lib-serif text-xl font-semibold">Nothing found for “{{ lastQuery }}”</h2>
        <p class="text-sm text-fg-muted mt-2">Try just the title, or the author’s last name.</p>
      </div>
    </template>

    <!-- Empty / welcome state with recent searches & active requests shortcut -->
    <div v-else-if="!searching && !error" class="px-4 pt-4">
      <div v-if="recentSearches.length" class="mb-5">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Recent searches</span>
          <button type="button" class="text-xs text-fg-muted hover:text-fg px-1" @click="clearRecent">Clear</button>
        </div>
        <div class="flex flex-wrap gap-2">
          <button v-for="q in recentSearches" :key="q" type="button" class="abs-pill" @click="applyRecent(q)">
            <span class="material-symbols text-sm opacity-70">history</span>
            <span class="truncate max-w-[200px]">{{ q }}</span>
          </button>
        </div>
      </div>

      <div class="abs-card px-6 py-8 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3" style="background: var(--lib-want-soft)">
          <span class="material-symbols text-3xl lib-text-want" aria-hidden="true">travel_explore</span>
        </div>
        <h2 class="lib-serif text-xl font-semibold">Find an audiobook</h2>
        <p class="text-sm text-fg-muted mt-2 leading-relaxed">Search by title, author or series. Tap Get on any book you don’t have and your server finds, downloads, and adds it to your library.</p>
        <nuxt-link v-if="openCount" to="/librarian/requests" class="lib-btn primary pill mt-5">
          <span class="material-symbols">download</span>
          {{ openCount }} request{{ openCount === 1 ? '' : 's' }} in progress
        </nuxt-link>
      </div>
    </div>

    <!-- Book detail bottom sheet -->
    <div v-if="inspected" class="fixed inset-0 z-50 bg-black/70 flex items-end" @click.self="inspected = null">
      <div class="w-full abs-sheet rounded-t-3xl pb-6 px-5 max-h-[82vh] overflow-y-auto">
        <div class="abs-sheet-handle" />
        <div class="flex items-start gap-4 mt-3">
          <librarian-cover :cover="inspected.cover" :title="inspected.title" size="lg" />
          <div class="flex-grow min-w-0 pt-0.5">
            <h2 class="lib-serif text-lg font-semibold leading-snug">{{ inspected.title }}</h2>
            <p v-if="inspected.subtitle" class="text-xs text-fg-muted mt-1 leading-snug">{{ inspected.subtitle }}</p>
            <p v-if="inspected.author" class="text-sm font-medium mt-2">{{ inspected.author }}</p>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span v-if="inspected.series" class="abs-pill">
                {{ inspected.series }}<template v-if="inspected.series_num !== '' && inspected.series_num != null"> #{{ inspected.series_num }}</template>
              </span>
              <span v-if="inspected.year" class="abs-pill">{{ inspected.year }}</span>
              <span v-if="inspected.narrator" class="abs-pill">{{ inspected.narrator }}</span>
            </div>
          </div>
          <button type="button" class="abs-icon-btn flex-none -mr-1 -mt-1" aria-label="Close" @click="inspected = null">
            <span class="material-symbols text-xl">close</span>
          </button>
        </div>

        <p v-if="inspected.description" class="text-sm text-fg-muted mt-4 leading-relaxed line-clamp-4">{{ inspected.description }}</p>

        <div class="mt-5 flex flex-col gap-2">
          <button v-if="inspectedCanGet" type="button" class="lib-btn primary block" :disabled="!!getting[inspected.key]" @click="get(inspected)">
            <span v-if="getting[inspected.key]" class="lib-spinner small" aria-hidden="true" />
            <span v-else class="material-symbols">download</span>
            {{ getting[inspected.key] ? 'Requesting…' : 'Get this audiobook' }}
          </button>
          <button v-else-if="inspectedState === 'ready' || inspectedState === 'owned'" type="button" class="lib-btn primary block" :disabled="!inspectedLibraryItemId" @click="openInspected">
            <span class="material-symbols">headphones</span>
            {{ inspectedState === 'ready' ? 'Listen now' : 'Open in library' }}
          </button>
          <nuxt-link v-else to="/librarian/requests" class="lib-btn block" @click.native="inspected = null">
            <span class="material-symbols lib-text-get">download</span>
            View request status
          </nuxt-link>
          <button v-if="inspected.author" type="button" class="lib-btn quiet block" @click="searchAuthor(inspected.author)">
            More by {{ inspected.author.split(',')[0].trim() }}
          </button>
        </div>
      </div>
    </div>
  </librarian-page>
</template>

<script>
import { ACTIVE, GETTABLE } from '@/utils/librarian'

const RECENT_KEY = 'abs_librarian_recent_searches'
const MAX_RECENT = 8

/** Find audiobooks that aren't in the library and "Get" them */
export default {
  data() {
    return {
      query: this.$store.state.librarian.search.query || '',
      searching: false,
      error: '',
      seq: 0,
      timer: null,
      getting: {},
      filter: 'all',
      recentSearches: [],
      inspected: null
    }
  },
  computed: {
    results() {
      return this.$store.state.librarian.search.results
    },
    lastQuery() {
      return this.$store.state.librarian.search.query
    },
    showResults() {
      return !!this.results && this.query.trim().length >= 2
    },
    openCount() {
      return this.$store.getters['librarian/openCount']
    },
    filters() {
      const list = this.results || []
      const stateOf = (r) => this.$store.getters['librarian/request'](r.request_id)?.state || r.state
      const avail = list.filter((r) => GETTABLE.includes(stateOf(r))).length
      const owned = list.filter((r) => stateOf(r) === 'owned' || stateOf(r) === 'ready').length
      const req = list.length - avail - owned
      return [
        { id: 'all', label: 'All', count: list.length },
        { id: 'available', label: 'Available', count: avail },
        { id: 'owned', label: 'In library', count: owned },
        { id: 'requested', label: 'Requested', count: req }
      ].filter((f) => f.id === 'all' || f.count > 0)
    },
    filteredResults() {
      const list = this.results || []
      if (this.filter === 'all') return list
      const stateOf = (r) => this.$store.getters['librarian/request'](r.request_id)?.state || r.state
      if (this.filter === 'available') return list.filter((r) => GETTABLE.includes(stateOf(r)))
      if (this.filter === 'owned') return list.filter((r) => stateOf(r) === 'owned' || stateOf(r) === 'ready')
      return list.filter((r) => !GETTABLE.includes(stateOf(r)) && stateOf(r) !== 'owned' && stateOf(r) !== 'ready')
    },
    inspectedLive() {
      return this.inspected ? this.$store.getters['librarian/request'](this.inspected.request_id) : null
    },
    inspectedState() {
      if (!this.inspected) return ''
      return this.inspectedLive?.state || this.inspected.state
    },
    inspectedCanGet() {
      return GETTABLE.includes(this.inspectedState)
    },
    inspectedLibraryItemId() {
      return this.inspectedLive?.library_item_id || this.inspected?.library_item_id || null
    },
    /** Results whose request is moving along: keep their progress fresh */
    hasActive() {
      return (this.results || []).some((r) => {
        const live = this.$store.getters['librarian/request'](r.request_id)
        return ACTIVE.includes(live ? live.state : r.state)
      })
    }
  },
  watch: {
    query(q) {
      clearTimeout(this.timer)
      this.error = ''
      const text = q.trim()
      if (!text) {
        this.seq++
        this.searching = false
        this.filter = 'all'
        this.$store.commit('librarian/setSearch', { query: '', results: null })
        return
      }
      if (text.length < 2) return
      this.timer = setTimeout(() => this.runSearch(text), 400)
    }
  },
  methods: {
    loadRecent() {
      try {
        const raw = localStorage.getItem(RECENT_KEY)
        this.recentSearches = raw ? JSON.parse(raw).filter((x) => typeof x === 'string') : []
      } catch {
        this.recentSearches = []
      }
    },
    saveRecent(text) {
      const clean = text.trim()
      if (clean.length < 2) return
      const next = [clean, ...this.recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT)
      this.recentSearches = next
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {}
    },
    clearRecent() {
      this.recentSearches = []
      try {
        localStorage.removeItem(RECENT_KEY)
      } catch {}
    },
    applyRecent(q) {
      this.query = q
      this.runSearch(q, true)
    },
    searchNow() {
      clearTimeout(this.timer)
      const text = this.query.trim()
      if (text.length < 2) return
      if (this.$refs.input) this.$refs.input.blur()
      this.runSearch(text, true)
    },
    async runSearch(text, force = false) {
      if (!force && text === this.lastQuery && this.results) return
      const seq = ++this.seq
      this.searching = true
      this.error = ''
      this.filter = 'all'
      try {
        const res = await this.$librarian.search(text)
        if (seq !== this.seq) return
        this.saveRecent(text)
        this.$store.commit('librarian/setSearch', { query: text, results: res?.results || [] })
      } catch (error) {
        if (seq !== this.seq) return
        this.error = error.offline ? '' : error.message
      } finally {
        if (seq === this.seq) this.searching = false
      }
    },
    clear() {
      this.query = ''
      this.$nextTick(() => this.$refs.input && this.$refs.input.focus())
    },
    inspect(r) {
      this.inspected = r
    },
    openInspected() {
      const id = this.inspectedLibraryItemId
      this.inspected = null
      if (id) this.$librarian.openBook(id)
    },
    searchAuthor(author) {
      const name = author.split(',')[0].trim()
      this.inspected = null
      this.query = name
      this.runSearch(name, true)
    },
    retry() {
      const text = this.query.trim()
      if (text.length >= 2 && (this.error || !this.results || text !== this.lastQuery)) this.runSearch(text, true)
      this.refreshRequests()
    },
    refreshRequests() {
      if (this.$librarian.signedIn) this.$librarian.refreshOpen().catch(() => {})
    },
    async get(r) {
      if (this.getting[r.key]) return
      await this.$hapticsImpact()
      this.$set(this.getting, r.key, true)
      try {
        const res = await this.$librarian.request(r)
        if (res?.state === 'owned') {
          this.$store.commit('librarian/patchResult', { key: r.key, patch: { state: 'owned', library_item_id: res.library_item_id } })
          this.$toast.info(`${r.title} is already in your library`)
        } else if (res?.id) {
          this.$store.commit('librarian/patchResult', { key: r.key, patch: { state: res.state, request_id: res.id, library_item_id: res.library_item_id || null } })
          this.$toast.success(`Requested ${r.title}. Your server is looking for it now.`)
        }
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server, so nothing was requested.' : error.message)
      } finally {
        this.$delete(this.getting, r.key)
      }
    }
  },
  mounted() {
    this.loadRecent()
    const text = this.query.trim()
    if (!this.results && text.length >= 2) this.runSearch(text)
    if (this.$store.state.librarian.open === null) this.refreshRequests()
  },
  beforeDestroy() {
    clearTimeout(this.timer)
  }
}
</script>
