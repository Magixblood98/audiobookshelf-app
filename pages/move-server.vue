<template>
  <div class="w-full h-full flex flex-col bg-bg">
    <!-- Sticky Header -->
    <div class="flex-none bg-bg border-b border-border/70 px-4 pt-3 pb-2.5 flex items-center gap-2">
      <h1 class="lib-serif text-xl font-semibold flex-grow">Move to this server</h1>
      <button v-if="connected && !applying" type="button" class="abs-icon-btn" aria-label="Check again" :disabled="checking" @click="check()">
        <span class="material-symbols text-xl" :class="checking ? 'animate-spin opacity-60' : ''">refresh</span>
      </button>
    </div>

    <div class="flex-grow overflow-y-auto px-4 py-4 pb-10">
      <div v-if="!connected" class="abs-card p-6 text-center">
        <span class="material-symbols text-4xl lib-text-want">dns</span>
        <p class="font-semibold mt-2">Not connected to a server</p>
        <p class="text-sm text-fg-muted mt-1">Connect to your new server address first, then come back here to re-link your downloads.</p>
      </div>

      <template v-else>
        <!-- Visual migration banner -->
        <div class="abs-card p-4">
          <div class="flex items-center gap-2 text-xs">
            <span class="abs-pill truncate max-w-[44%]">{{ shortHost(oldAddressText) }}</span>
            <span class="material-symbols text-base lib-text-want flex-none">arrow_forward</span>
            <span class="abs-pill on truncate max-w-[44%]">{{ shortHost(currentAddress) }}</span>
          </div>
          <p class="mt-2.5 text-xs text-fg-muted leading-relaxed">
            Downloads stay linked to the server address they came from. Moving them makes this server their home and syncs whichever position is newer.
          </p>
        </div>

        <!-- Scanning progress -->
        <div v-if="checking" class="mt-4 abs-card p-4">
          <div class="flex items-center gap-3">
            <span class="lib-spinner lib-text-want" aria-hidden="true" />
            <div class="flex-grow">
              <p class="text-sm font-medium">Matching books on this server…</p>
              <p class="text-xs text-fg-muted mt-0.5 tabular-nums">{{ step.done }} of {{ step.total || '…' }}</p>
            </div>
          </div>
          <div class="lib-bar" :class="{ indeterminate: !step.total }">
            <i :style="{ width: scanPct + '%' }" />
          </div>
        </div>

        <div v-else-if="error" class="mt-4 p-4 abs-card border-l-4 border-error text-sm">
          <p class="text-error font-medium">{{ error }}</p>
          <button type="button" class="lib-btn small pill mt-3" @click="check()">Try again</button>
        </div>

        <template v-else-if="plan">
          <div v-if="!plan.downloads.length && !plan.streams.length" class="mt-4 abs-card p-6 text-center">
            <span class="material-symbols text-4xl text-success fill">check_circle</span>
            <p class="font-semibold mt-2">Everything is already on this server</p>
            <p class="text-xs text-fg-muted mt-1 leading-relaxed">All local downloads belong to this connection, and there are no newer streamed positions to upload.</p>
          </div>

          <!-- Quick bulk toggle when multiple conflicts exist -->
          <div v-if="selectableCount > 1" class="flex items-center justify-end gap-2 mt-4">
            <button type="button" class="abs-pill" @click="setAllUsePhone(true)">Use phone’s for all</button>
            <button type="button" class="abs-pill" @click="setAllUsePhone(false)">Keep server’s</button>
          </div>

          <!-- Downloads -->
          <template v-if="plan.downloads.length">
            <h2 class="lib-section px-0">Downloads · {{ plan.downloads.length }}</h2>
            <div class="space-y-2">
              <div v-for="d in plan.downloads" :key="d.localLibraryItemId" class="abs-card p-3.5">
                <div class="flex items-start gap-3">
                  <div class="flex-grow min-w-0">
                    <p class="lib-serif text-sm font-semibold truncate">{{ d.title }}</p>
                    <p v-if="d.author" class="text-xs text-fg-muted truncate mt-0.5">{{ d.author }}</p>
                    <p v-if="d.error" class="text-xs text-error mt-1">Couldn’t check: {{ d.error }}</p>
                    <p v-else-if="!d.newItemId" class="text-xs text-warning mt-1">Not found on this server · stays unchanged.</p>
                    <template v-else>
                      <p v-if="d.missingOnServer" class="text-xs text-fg-muted mt-1">Files missing on server, but download plays & syncs fine.</p>
                      <p v-if="!d.isPodcast" class="text-xs mt-1 leading-snug" :class="d.direction === 'phone' ? 'text-success' : 'text-fg-muted'">{{ positionLine(d) }}</p>
                      <p v-else class="text-xs text-fg-muted mt-1">Podcast · moved; episode progress syncs as you play.</p>
                    </template>
                  </div>
                  <label v-if="d.newItemId && d.phone && d.direction !== 'none' && d.direction !== 'same'" class="flex-none flex flex-col items-end gap-1 cursor-pointer">
                    <input v-model="d.usePhone" type="checkbox" class="lib-switch" />
                    <span class="text-xxs text-fg-muted">{{ d.usePhone ? 'Phone’s' : 'Server’s' }}</span>
                  </label>
                </div>
              </div>
            </div>
          </template>

          <!-- Streams -->
          <template v-if="plan.streams.length">
            <h2 class="lib-section px-0 mt-3">Streamed on this phone · {{ plan.streams.length }}</h2>
            <p class="text-xs text-fg-muted mb-2">Newer positions recorded in this phone’s listening log:</p>
            <div class="space-y-2">
              <div v-for="s in plan.streams" :key="s.itemId" class="abs-card p-3.5 flex items-start gap-3">
                <div class="flex-grow min-w-0">
                  <p class="lib-serif text-sm font-semibold truncate">{{ s.title }}</p>
                  <p class="text-xs text-success mt-1 leading-snug">{{ positionLine(s) }}</p>
                </div>
                <label class="flex-none flex flex-col items-end gap-1 cursor-pointer">
                  <input v-model="s.usePhone" type="checkbox" class="lib-switch" />
                  <span class="text-xxs text-fg-muted">{{ s.usePhone ? 'Upload' : 'Skip' }}</span>
                </label>
              </div>
            </div>
          </template>

          <div v-if="movable || uploads" class="mt-6">
            <button type="button" class="lib-btn primary block" :disabled="applying" @click="apply">
              <span v-if="applying" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">drive_file_move</span>
              {{ applying ? 'Moving…' : applyLabel }}
            </button>
            <p class="text-xxs text-fg-muted text-center mt-2 leading-relaxed">
              Toggle on (“Phone’s”) to upload this phone’s position to the server. Toggle off to keep the server’s position.
            </p>
          </div>
        </template>

        <!-- Result summary -->
        <div v-if="result" class="mt-5 p-4 abs-card border-l-4 border-success text-sm space-y-1">
          <p class="font-semibold text-success flex items-center gap-1.5">
            <span class="material-symbols text-lg fill">check_circle</span>Migration complete
          </p>
          <p>Moved {{ result.moved.items }} download{{ result.moved.items === 1 ? '' : 's' }} to this server<template v-if="result.moved.sessions"> with {{ result.moved.sessions }} saved session{{ result.moved.sessions === 1 ? '' : 's' }}</template>.</p>
          <p v-if="result.uploaded">Uploaded {{ result.uploaded }} position{{ result.uploaded === 1 ? '' : 's' }} from this phone.</p>
          <p v-if="result.pulled.length" class="text-xs text-fg-muted">Updated from server: {{ result.pulled.join(', ') }}.</p>
          <p v-for="f in result.failed" :key="f.title" class="text-xs text-error">Couldn’t upload {{ f.title }}: {{ f.error }}</p>
          <div class="pt-2">
            <button type="button" class="lib-btn small pill" @click="$router.push('/bookshelf')">Back to Home</button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return { plan: null, checking: false, applying: false, error: '', result: null, step: { done: 0, total: 0 } }
  },
  computed: {
    connected() {
      return !!this.$store.state.user.user && !!this.$store.state.user.serverConnectionConfig
    },
    currentAddress() {
      return this.$store.getters['user/getServerAddress']
    },
    oldAddressText() {
      return this.plan?.oldAddresses?.join(', ') || 'Previous server'
    },
    scanPct() {
      if (!this.step.total) return 15
      return Math.min(100, Math.round((this.step.done / this.step.total) * 100))
    },
    selectableCount() {
      if (!this.plan) return 0
      const dl = this.plan.downloads.filter((d) => d.newItemId && d.phone && d.direction !== 'none' && d.direction !== 'same').length
      return dl + this.plan.streams.length
    },
    movable() {
      return this.plan ? this.plan.downloads.filter((d) => d.newItemId).length : 0
    },
    uploads() {
      if (!this.plan) return 0
      return this.plan.downloads.filter((d) => d.newItemId && d.usePhone && d.phone).length + this.plan.streams.filter((s) => s.usePhone).length
    },
    applyLabel() {
      const parts = []
      if (this.movable) parts.push(`Move ${this.movable} download${this.movable === 1 ? '' : 's'}`)
      if (this.uploads) parts.push(`upload ${this.uploads} position${this.uploads === 1 ? '' : 's'}`)
      const s = parts.join(' & ')
      return s.charAt(0).toUpperCase() + s.slice(1)
    }
  },
  methods: {
    shortHost(addr) {
      return String(addr || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '')
    },
    setAllUsePhone(val) {
      if (!this.plan) return
      this.plan.downloads.forEach((d) => {
        if (d.newItemId && d.phone && d.direction !== 'none' && d.direction !== 'same') d.usePhone = val
      })
      this.plan.streams.forEach((s) => (s.usePhone = val))
    },
    ts(sec) {
      return this.$secondsToTimestamp(Math.max(0, sec || 0))
    },
    when(ms) {
      if (!ms) return ''
      return new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    },
    pos(p) {
      if (!p) return 'nothing'
      return p.isFinished ? 'finished' : this.ts(p.currentTime)
    },
    positionLine(r) {
      const phone = `Phone ${this.pos(r.phone)}${r.phone ? ' (' + this.when(r.phone.lastUpdate) + ')' : ''}`
      const server = `server ${this.pos(r.server)}${r.server ? ' (' + this.when(r.server.lastUpdate) + ')' : ''}`
      if (r.direction === 'none') return `No position on this phone · ${server}`
      if (r.direction === 'same') return `Same place on both: ${this.pos(r.phone)}`
      if (r.direction === 'phone') return `${phone} is newer than ${server}`
      return `${server.charAt(0).toUpperCase() + server.slice(1)} is newer than ${phone.charAt(0).toLowerCase() + phone.slice(1)}`
    },
    async check({ keepResult = false } = {}) {
      if (this.checking || !this.connected) return
      this.checking = true
      this.error = ''
      if (!keepResult) this.result = null
      this.step = { done: 0, total: 0 }
      try {
        this.plan = await this.$serverMove.plan((done, total) => (this.step = { done, total }))
      } catch (error) {
        this.plan = null
        this.error = `Couldn’t check: ${error.message || error}. Is Tailscale on?`
      } finally {
        this.checking = false
      }
    },
    async apply() {
      if (this.applying || !this.plan) return
      await this.$hapticsImpact()
      this.applying = true
      try {
        this.result = await this.$serverMove.apply(this.plan)
        this.$toast.success('Moved to this server')
        this.plan = null
        const left = await this.$serverMove.otherServerDownloads()
        if (left.length) this.check({ keepResult: true })
      } catch (error) {
        this.$toast.error(`Couldn’t move: ${error.message || error}`)
      } finally {
        this.applying = false
      }
    }
  },
  mounted() {
    this.check()
  }
}
</script>
