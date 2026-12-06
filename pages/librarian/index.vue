<template>
  <librarian-page title="Find audiobooks" tab="find" :poll="hasActive" @poll="refreshRequests" @retry="retry">
    <div class="px-4 pt-3 pb-2">
      <form class="relative" role="search" @submit.prevent="searchNow">
        <span class="material-symbols absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none" aria-hidden="true">search</span>
        <input ref="input" v-model="query" type="search" enterkeyhint="search" class="lib-input lib-search" placeholder="Title, author or series" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search for audiobooks" />
        <span v-if="searching" class="lib-spinner absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-muted" role="status" aria-label="Searching" />
        <button v-else-if="query" type="button" class="material-symbols absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-fg-muted" aria-label="Clear the search" @click="clear">close</button>
      </form>
    </div>

    <p v-if="error" class="mx-4 mt-1 text-sm text-error">
      {{ error }}<button type="button" class="underline ml-2" @click="searchNow">Try again</button>
    </p>

    <template v-if="showResults">
      <div v-if="results.length" class="border-t border-border mt-1">
        <librarian-result-row v-for="r in results" :key="r.key" :result="r" :busy="!!getting[r.key]" @get="get(r)" />
      </div>
      <div v-else-if="!searching" class="px-8 py-12 text-center">
        <h2 class="lib-serif text-xl font-semibold">Nothing found for “{{ lastQuery }}”</h2>
        <p class="text-fg-muted mt-2">Try just the title, or the author’s last name.</p>
      </div>
    </template>

    <div v-else-if="!searching && !error" class="px-8 py-12 text-center">
      <span class="material-symbols text-5xl lib-text-want" aria-hidden="true">travel_explore</span>
      <h2 class="lib-serif text-xl font-semibold mt-2">Find an audiobook</h2>
      <p class="text-fg-muted mt-2">Search by title, author or series. Tap Get on one you don’t have, and your server finds it, downloads it and adds it to your library.</p>
      <nuxt-link v-if="openCount" to="/librarian/requests" class="lib-btn mt-5">{{ openCount }} request{{ openCount === 1 ? '' : 's' }} in progress</nuxt-link>
    </div>
  </librarian-page>
</template>

<script>
import { ACTIVE } from '@/utils/librarian'

/** Find audiobooks that aren't in the library and "Get" them */
export default {
  data() {
    return {
      query: this.$store.state.librarian.search.query || '',
      searching: false,
      error: '',
      seq: 0,
      timer: null,
      getting: {}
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
        this.$store.commit('librarian/setSearch', { query: '', results: null })
        return
      }
      if (text.length < 2) return
      this.timer = setTimeout(() => this.runSearch(text), 400)
    }
  },
  methods: {
    searchNow() {
      clearTimeout(this.timer)
      const text = this.query.trim()
      if (text.length < 2) return
      if (this.$refs.input) this.$refs.input.blur() // put the keyboard away
      this.runSearch(text, true)
    },
    async runSearch(text, force = false) {
      if (!force && text === this.lastQuery && this.results) return
      const seq = ++this.seq
      this.searching = true
      this.error = ''
      try {
        const res = await this.$librarian.search(text)
        if (seq !== this.seq) return
        this.$store.commit('librarian/setSearch', { query: text, results: res?.results || [] })
      } catch (error) {
        if (seq !== this.seq) return
        // "Can't reach your server" is shown by the banner above, with a way to fix it
        this.error = error.offline ? '' : error.message
      } finally {
        if (seq === this.seq) this.searching = false
      }
    },
    clear() {
      this.query = ''
      this.$nextTick(() => this.$refs.input && this.$refs.input.focus())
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
    const text = this.query.trim()
    if (!this.results && text.length >= 2) this.runSearch(text)
    if (this.$store.state.librarian.open === null) this.refreshRequests()
  },
  beforeDestroy() {
    clearTimeout(this.timer)
  }
}
</script>
