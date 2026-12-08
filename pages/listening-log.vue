<template>
  <div class="w-full h-full flex flex-col bg-bg">
    <!-- Sticky Header -->
    <div class="flex-none bg-bg border-b border-border/70 px-4 pt-3 pb-2.5 flex items-center gap-1">
      <h1 class="lib-serif text-xl font-semibold flex-grow">Listening log</h1>
      <button v-if="rows.length > 3" type="button" class="abs-icon-btn" :class="{ 'lib-text-want': showSearch }" aria-label="Filter by book" @click="toggleSearch">
        <span class="material-symbols text-xl">{{ showSearch ? 'search_off' : 'search' }}</span>
      </button>
      <button type="button" class="abs-icon-btn" aria-label="Refresh" :disabled="loading" @click="load">
        <span class="material-symbols text-xl" :class="loading ? 'animate-spin opacity-60' : ''">refresh</span>
      </button>
    </div>

    <div class="flex-grow overflow-y-auto px-4 py-4 pb-10">
      <!-- Optional search bar -->
      <div v-if="showSearch" class="relative mb-3">
        <span class="material-symbols absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none" aria-hidden="true">search</span>
        <input ref="searchInput" v-model="searchQuery" type="search" class="lib-input lib-search" placeholder="Filter by book title or device" autocomplete="off" />
        <button v-if="searchQuery" type="button" class="material-symbols absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-fg-muted" aria-label="Clear filter" @click="searchQuery = ''">close</button>
      </div>

      <!-- Summary Hero + 7-day Activity Bar Chart -->
      <div class="abs-card p-4">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div v-for="t in totals" :key="t.label" class="rounded-xl py-2 px-1" style="background: var(--abs-surface-2)">
            <p class="text-base font-bold tabular-nums leading-tight">{{ t.value }}</p>
            <p class="text-xxs uppercase tracking-wider text-fg-muted mt-0.5">{{ t.label }}</p>
          </div>
        </div>

        <!-- 7-day mini bar chart -->
        <div class="mt-4 pt-3 border-t border-border/50">
          <div class="flex items-center justify-between text-xxs text-fg-muted mb-2">
            <span class="uppercase tracking-wider font-semibold">Last 7 days</span>
            <span v-if="peakDayLabel">Peak: {{ peakDayLabel }}</span>
          </div>
          <div class="grid grid-cols-7 gap-2 items-end h-14">
            <div v-for="bar in last7Days" :key="bar.key" class="flex flex-col items-center h-full justify-end gap-1">
              <div class="w-full flex-grow flex items-end justify-center">
                <div
                  class="w-full max-w-[22px] rounded-t-md transition-all duration-500"
                  :style="{
                    height: Math.max(bar.pct, bar.sec > 0 ? 12 : 4) + '%',
                    background: bar.isToday ? 'var(--lib-want)' : bar.sec > 0 ? 'var(--lib-get)' : 'var(--abs-surface-2)'
                  }"
                />
              </div>
              <span class="text-xxs leading-none" :class="bar.isToday ? 'lib-text-want font-semibold' : 'text-fg-muted'">{{ bar.shortDay }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Sync warning card -->
      <div v-if="unsynced.length" class="mt-3 p-3.5 abs-card border-l-4 border-warning">
        <div class="flex items-start gap-2.5">
          <span class="material-symbols text-xl text-warning flex-none mt-0.5">cloud_off</span>
          <div class="flex-grow min-w-0">
            <p class="text-sm font-medium">{{ unsynced.length === 1 ? '1 offline session' : unsynced.length + ' offline sessions' }} waiting to sync</p>
            <p class="text-xs text-fg-muted mt-0.5">Other devices won’t know your latest position until these upload.</p>
            <button type="button" class="lib-btn small primary pill mt-2.5" :disabled="syncing || tailscale.busy" @click="syncNow">
              <span v-if="syncing || tailscale.busy" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">{{ needsTailscale ? 'vpn_lock' : 'cloud_upload' }}</span>
              {{ needsTailscale ? 'Turn on Tailscale & sync' : 'Sync now' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Regression alert card -->
      <div v-if="regressions.length" class="mt-3 p-3.5 abs-card border-l-4 border-error">
        <div class="flex items-start gap-2.5">
          <span class="material-symbols text-xl text-error flex-none mt-0.5">history</span>
          <div class="flex-grow min-w-0">
            <p class="text-sm font-medium">Position jumped back {{ regressions.length === 1 ? 'once' : regressions.length + ' times' }}</p>
            <p class="text-xs text-fg-muted mt-0.5">Tap <b>Go to</b> on a flagged session below to jump right back to where you actually stopped.</p>
          </div>
        </div>
      </div>

      <p v-if="serverNote" class="text-xs text-fg-muted mt-3 px-1 flex items-center gap-1.5">
        <span class="material-symbols text-sm">info</span>
        <span>{{ serverNote }}</span>
      </p>

      <!-- Filter chips -->
      <div v-if="rows.length" class="abs-chips mt-4 pb-1">
        <button v-for="f in filterChips" :key="f.id" type="button" class="abs-pill" :class="[filter === f.id ? 'on' : '', f.tone || '']" @click="filter = f.id">
          <span>{{ f.label }}</span>
          <span class="opacity-65 text-xs">{{ f.count }}</span>
        </button>
      </div>

      <!-- Empty state -->
      <div v-if="!filteredRows.length && !loading" class="mt-4 abs-card px-6 py-10 text-center">
        <span class="material-symbols text-4xl text-fg-muted opacity-60" aria-hidden="true">history</span>
        <p class="text-sm text-fg-muted mt-2">
          {{ rows.length ? 'No sessions match this filter.' : 'Nothing listened yet. Sessions show up here as you listen.' }}
        </p>
        <button v-if="rows.length" type="button" class="lib-btn small pill mt-3" @click="resetFilters">Show all sessions</button>
      </div>

      <!-- Sessions grouped by day -->
      <div v-for="day in days" :key="day.key" class="mt-5">
        <div class="flex items-baseline justify-between px-1 mb-2">
          <h2 class="text-xs font-bold uppercase tracking-wider text-fg-muted">{{ day.label }}</h2>
          <span class="text-xs font-medium lib-text-want tabular-nums">{{ fmtDuration(day.listened) }}</span>
        </div>

        <div class="space-y-2">
          <div v-for="r in day.rows" :key="r.key" class="abs-card p-3" :class="r.lost ? 'border-error/60' : ''">
            <div class="flex items-start gap-3">
              <div class="flex-none cursor-pointer" @click="open(r)">
                <librarian-cover :cover="r.itemId ? cover(r.itemId) : null" :title="r.title" size="sm" />
              </div>
              <div class="flex-grow min-w-0 cursor-pointer" @click="open(r)">
                <div class="flex items-baseline justify-between gap-2">
                  <p class="lib-serif text-sm font-semibold truncate leading-snug">{{ r.title }}</p>
                  <span class="text-xs font-semibold tabular-nums flex-none text-fg-muted">{{ fmtDuration(r.listened) }}</span>
                </div>
                <p class="text-xs text-fg-muted font-mono mt-0.5">
                  {{ ts(r.startPos) }} → {{ ts(r.endPos) }}
                </p>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xxs text-fg-muted mt-1">
                  <span>{{ clock(r.startedAt) }}</span>
                  <span>·</span>
                  <span class="inline-flex items-center gap-0.5"><span class="material-symbols text-xs leading-none">{{ r.icon }}</span>{{ r.device }}</span>
                  <template v-if="r.sync === false">
                    <span class="inline-flex items-center gap-0.5 text-warning font-medium"><span class="material-symbols text-xs leading-none">cloud_off</span>unsynced</span>
                  </template>
                  <template v-else-if="r.sync === true">
                    <span class="inline-flex items-center gap-0.5 text-success"><span class="material-symbols text-xs leading-none">cloud_done</span>synced</span>
                  </template>
                </div>
              </div>
            </div>

            <div v-if="r.lost" class="mt-2.5 pt-2.5 border-t border-error/30 flex items-center gap-2 text-xs text-error">
              <span class="material-symbols text-base flex-none">history</span>
              <span class="flex-grow leading-snug">Started {{ fmtDuration(r.lost) }} behind {{ r.lostFrom }} ({{ ts(r.goTo) }})</span>
              <button type="button" class="lib-btn small danger pill flex-none" @click="goTo(r)">Go to {{ ts(r.goTo) }}</button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="hasMore" class="text-center pt-5">
        <button type="button" class="lib-btn small pill" :disabled="loading" @click="loadMore">
          <span v-if="loading" class="lib-spinner small" aria-hidden="true" />Show older sessions
        </button>
      </div>
      <p class="text-xxs text-fg-muted text-center mt-6 leading-relaxed">This phone’s sessions are recorded locally even offline. Other devices’ sessions load when your server is reachable.</p>
    </div>
  </div>
</template>

<script>
const DAY = 86400000

export default {
  data() {
    return {
      server: [],
      page: 0,
      hasMore: false,
      loading: false,
      syncing: false,
      serverNote: '',
      filter: 'all',
      showSearch: false,
      searchQuery: ''
    }
  },
  computed: {
    tailscale() {
      return this.$store.state.tailscale
    },
    needsTailscale() {
      return this.tailscale.installed && !this.tailscale.connected
    },
    local() {
      return this.$store.state.listening.log
    },
    unsynced() {
      return this.local.filter((e) => e.method === 'download' && e.sync === false)
    },
    /** This phone's log plus the server's sessions (other devices, older history), oldest first, with jumps marked */
    rows() {
      const localIds = new Set(this.local.map((e) => e.id))
      const fromLocal = this.local.map((e) => ({
        key: 'l' + e.id,
        itemId: e.itemId,
        localId: e.localId,
        title: e.title,
        startedAt: e.startedAt,
        startPos: e.startPos,
        endPos: e.endPos,
        listened: e.listened || 0,
        isThisPhone: true,
        device: e.method === 'download' ? 'This phone · download' : 'This phone · stream',
        icon: e.method === 'download' ? 'download_for_offline' : 'smartphone',
        sync: e.method === 'download' ? e.sync : null
      }))
      const fromServer = this.server
        .filter((s) => !localIds.has(s.id) && !this.local.some((e) => e.itemId === s.libraryItemId && Math.abs(e.startedAt - s.startedAt) < 90000))
        .map((s) => {
          const rate = s.playbackRate || 1
          const isDownload = s.playMethod === 3
          const client = s.deviceInfo?.clientName || 'Another device'
          const phone = /^Abs (Android|iOS)/.test(client)
          return {
            key: 's' + s.id,
            itemId: s.libraryItemId,
            title: s.displayTitle || 'Untitled',
            startedAt: s.startedAt,
            startPos: isDownload ? Math.max(0, s.currentTime - (s.timeListening || 0) * rate) : s.startTime || 0,
            endPos: s.currentTime || 0,
            listened: s.timeListening || 0,
            isThisPhone: phone,
            device: phone ? `Phone · ${isDownload ? 'download' : 'stream'}` : client,
            icon: phone ? (isDownload ? 'download_for_offline' : 'smartphone') : /bot/i.test(client) ? 'smart_toy' : 'devices',
            sync: null
          }
        })
      const all = [...fromLocal, ...fromServer].filter((r) => r.listened > 5 || r.endPos - r.startPos > 5).sort((a, b) => a.startedAt - b.startedAt)
      const lastByItem = {}
      for (const r of all) {
        const key = r.itemId || r.localId
        const prev = lastByItem[key]
        if (prev && r.startPos < prev.endPos - 180) {
          r.lost = prev.endPos - r.startPos
          r.goTo = prev.endPos
          r.lostFrom = prev.device.startsWith('This phone') || prev.device.startsWith('Phone') ? 'this phone' : prev.device
        }
        if (!prev || r.endPos > 0) lastByItem[key] = r
      }
      return all.reverse()
    },
    regressions() {
      return this.rows.filter((r) => r.lost)
    },
    filterChips() {
      const phoneCount = this.rows.filter((r) => r.isThisPhone).length
      const otherCount = this.rows.length - phoneCount
      const unsyncedCount = this.rows.filter((r) => r.sync === false).length
      return [
        { id: 'all', label: 'All', count: this.rows.length },
        { id: 'phone', label: 'This phone', count: phoneCount },
        { id: 'other', label: 'Other devices', count: otherCount },
        { id: 'jumps', label: 'Jumps', count: this.regressions.length, tone: this.filter !== 'jumps' ? 'error' : '' },
        { id: 'unsynced', label: 'Unsynced', count: unsyncedCount, tone: this.filter !== 'unsynced' ? 'warning' : '' }
      ].filter((c) => c.id === 'all' || c.count > 0)
    },
    filteredRows() {
      let list = this.rows
      if (this.filter === 'phone') list = list.filter((r) => r.isThisPhone)
      else if (this.filter === 'other') list = list.filter((r) => !r.isThisPhone)
      else if (this.filter === 'jumps') list = list.filter((r) => !!r.lost)
      else if (this.filter === 'unsynced') list = list.filter((r) => r.sync === false)
      const q = this.searchQuery.trim().toLowerCase()
      if (q) list = list.filter((r) => (r.title || '').toLowerCase().includes(q) || (r.device || '').toLowerCase().includes(q))
      return list
    },
    days() {
      const out = []
      for (const r of this.filteredRows) {
        const d = new Date(r.startedAt)
        const key = d.toDateString()
        let day = out.find((x) => x.key === key)
        if (!day) out.push((day = { key, label: this.dayLabel(d), rows: [], listened: 0 }))
        day.rows.push(r)
        day.listened += r.listened
      }
      return out
    },
    totals() {
      const now = Date.now()
      const startOfDay = new Date().setHours(0, 0, 0, 0)
      const sum = (since) => this.rows.filter((r) => r.startedAt >= since).reduce((a, r) => a + r.listened, 0)
      return [
        { label: 'Today', value: this.fmtDuration(sum(startOfDay)) },
        { label: '7 days', value: this.fmtDuration(sum(now - 7 * DAY)) },
        { label: '30 days', value: this.fmtDuration(sum(now - 30 * DAY)) }
      ]
    },
    last7Days() {
      const byDay = {}
      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)
      for (const r of this.rows) {
        const d = new Date(r.startedAt)
        d.setHours(0, 0, 0, 0)
        const k = d.getTime()
        byDay[k] = (byDay[k] || 0) + (r.listened || 0)
      }
      const bars = []
      let max = 0
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(todayStart.getTime() - offset * DAY)
        const sec = byDay[d.getTime()] || 0
        if (sec > max) max = sec
        bars.push({
          key: d.getTime(),
          shortDay: d.toLocaleDateString([], { weekday: 'narrow' }),
          sec,
          isToday: offset === 0
        })
      }
      return bars.map((b) => ({ ...b, pct: max ? Math.round((b.sec / max) * 100) : 0 }))
    },
    peakDayLabel() {
      const peak = Math.max(...this.last7Days.map((b) => b.sec))
      return peak > 60 ? this.fmtDuration(peak) : ''
    }
  },
  methods: {
    toggleSearch() {
      this.showSearch = !this.showSearch
      if (this.showSearch) this.$nextTick(() => this.$refs.searchInput && this.$refs.searchInput.focus())
      else this.searchQuery = ''
    },
    resetFilters() {
      this.filter = 'all'
      this.searchQuery = ''
    },
    ts(sec) {
      return this.$secondsToTimestamp(Math.max(0, sec || 0))
    },
    fmtDuration(sec) {
      const m = Math.round((sec || 0) / 60)
      if (m < 60) return `${m}m`
      const h = Math.floor(m / 60)
      const rem = m % 60
      return rem ? `${h}h ${rem}m` : `${h}h`
    },
    clock(t) {
      return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    },
    dayLabel(d) {
      const today = new Date().toDateString()
      const yesterday = new Date(Date.now() - DAY).toDateString()
      if (d.toDateString() === today) return 'Today'
      if (d.toDateString() === yesterday) return 'Yesterday'
      return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
    },
    cover(id) {
      return this.$store.getters['globals/getLibraryItemCoverSrcById'](id)
    },
    open(r) {
      if (r.itemId || r.localId) this.$router.push(`/item/${r.itemId || r.localId}`)
    },
    async goTo(r) {
      await this.$hapticsImpact()
      await this.$listening.playEntry({ id: r.itemId || r.localId }, { startTime: r.goTo })
      this.$toast.info(`Playing ${r.title} from ${this.ts(r.goTo)}`)
    },
    async syncNow() {
      await this.$hapticsImpact()
      this.syncing = true
      try {
        if (this.needsTailscale) {
          const ok = await this.$tailscale.turnOn()
          if (!ok) return this.$toast.error('Tailscale didn’t connect. Open the Tailscale app to check it’s signed in.')
        }
        const { pushed, pulled } = await this.$progressSync.syncNow()
        if (pushed.ok) {
          await this.$listening.markAllSynced()
          this.$toast.success(pulled.length ? `Synced. ${pulled.length} download${pulled.length === 1 ? '' : 's'} updated from the server.` : 'Synced')
          this.load()
        } else {
          this.$toast.error(`Couldn’t sync: ${pushed.error || 'the server didn’t answer'}`)
        }
      } finally {
        this.syncing = false
      }
    },
    async fetchPage(page) {
      return await Promise.race([
        this.$nativeHttp.get(`/api/me/listening-sessions?itemsPerPage=100&page=${page}`, { connectTimeout: 5000, readTimeout: 10000 }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 11000))
      ])
    },
    async load() {
      if (this.loading) return
      this.loading = true
      this.serverNote = ''
      try {
        if (!this.$store.state.user.user) {
          this.serverNote = 'Showing this phone only. Connect to your server to see other devices too.'
          return
        }
        const res = await this.fetchPage(0)
        this.server = res.sessions || []
        this.page = 0
        this.hasMore = (res.numPages || 1) > 1
      } catch (error) {
        this.serverNote = this.needsTailscale ? 'Showing this phone only. Turn on Tailscale to see other devices.' : 'Showing this phone only: the server didn’t answer.'
      } finally {
        this.loading = false
      }
    },
    async loadMore() {
      this.loading = true
      try {
        const res = await this.fetchPage(this.page + 1)
        this.page++
        this.server = [...this.server, ...(res.sessions || [])]
        this.hasMore = this.page + 1 < (res.numPages || 1)
      } catch {
        this.$toast.error('Couldn’t load older sessions')
      } finally {
        this.loading = false
      }
    }
  },
  mounted() {
    this.$tailscale.refresh()
    this.load()
  }
}
</script>
