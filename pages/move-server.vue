<template>
  <div class="w-full h-full overflow-y-auto px-4 py-5">
    <div class="flex items-center">
      <h1 class="text-xl font-semibold flex-grow">Move to this server</h1>
      <button v-if="connected && !applying" type="button" class="material-symbols text-2xl px-1" :class="checking ? 'animate-spin opacity-60' : ''" aria-label="Check again" @click="check()">refresh</button>
    </div>

    <p v-if="!connected" class="mt-4 text-sm">Connect to your server first (the new address), then come back here.</p>

    <template v-else>
      <p class="mt-2 text-sm text-fg-muted">
        Downloads remember the server they came from. Yours still point at <b>{{ oldAddressText }}</b>, so this app won’t sync their progress with <b>{{ currentAddress }}</b>. Moving them makes this server their home and uploads whichever position is newer.
      </p>

      <div v-if="checking" class="mt-6 text-center text-sm text-fg-muted">
        <p>Looking up your books on this server… {{ step.done }} / {{ step.total }}</p>
      </div>
      <p v-else-if="error" class="mt-4 p-3 rounded-md border border-error bg-error/10 text-sm">{{ error }}</p>

      <template v-else-if="plan">
        <p v-if="!plan.downloads.length && !plan.streams.length" class="mt-6 text-sm">
          Nothing to move: every download already belongs to this server, and this phone has no newer positions for streamed books.
        </p>

        <!-- Downloads -->
        <template v-if="plan.downloads.length">
          <h2 class="mt-5 text-sm font-semibold uppercase text-fg-muted">Downloads ({{ plan.downloads.length }})</h2>
          <div v-for="d in plan.downloads" :key="d.localLibraryItemId" class="py-2.5 border-b border-border">
            <div class="flex items-start gap-3">
              <div class="flex-grow min-w-0">
                <p class="text-sm truncate">{{ d.title }}</p>
                <p v-if="d.author" class="text-xs text-fg-muted truncate">{{ d.author }}</p>
                <p v-if="d.error" class="text-xs text-error mt-0.5">Couldn’t check: {{ d.error }}</p>
                <p v-else-if="!d.newItemId" class="text-xs text-warning mt-0.5">Not found on this server, so it stays as it is.</p>
                <template v-else>
                  <p v-if="d.missingOnServer" class="text-xs text-fg-muted mt-0.5">On the server, but its files are missing there right now. Your download still plays, and progress still syncs.</p>
                  <p v-if="!d.isPodcast" class="text-xs mt-0.5" :class="d.direction === 'phone' ? 'text-success' : 'text-fg-muted'">{{ positionLine(d) }}</p>
                  <p v-else class="text-xs text-fg-muted mt-0.5">Podcast: moved; episode progress syncs as you play.</p>
                </template>
              </div>
              <label v-if="d.newItemId && d.phone && d.direction !== 'none' && d.direction !== 'same'" class="flex-none flex items-center gap-1 text-xs pt-0.5">
                <input v-model="d.usePhone" type="checkbox" class="w-4 h-4" />
                Phone’s
              </label>
            </div>
          </div>
        </template>

        <!-- Streams -->
        <template v-if="plan.streams.length">
          <h2 class="mt-6 text-sm font-semibold uppercase text-fg-muted">Streamed on this phone ({{ plan.streams.length }})</h2>
          <p class="text-xs text-fg-muted mt-1">This phone’s listening log has newer positions for these than the server does.</p>
          <div v-for="s in plan.streams" :key="s.itemId" class="py-2.5 border-b border-border flex items-start gap-3">
            <div class="flex-grow min-w-0">
              <p class="text-sm truncate">{{ s.title }}</p>
              <p class="text-xs text-success mt-0.5">{{ positionLine(s) }}</p>
            </div>
            <label class="flex-none flex items-center gap-1 text-xs pt-0.5">
              <input v-model="s.usePhone" type="checkbox" class="w-4 h-4" />
              Phone’s
            </label>
          </div>
        </template>

        <div v-if="movable || uploads" class="mt-6">
          <ui-btn color="primary" class="w-full" :loading="applying" @click="apply">{{ applyLabel }}</ui-btn>
          <p class="text-xxs text-fg-muted text-center mt-2">Ticked “Phone’s” means the server takes this phone’s position. Unticked keeps the server’s, and the download catches up.</p>
        </div>
      </template>

      <div v-if="result" class="mt-6 p-3 rounded-md border border-success bg-success/10 text-sm">
        <p>Moved {{ result.moved.items }} download{{ result.moved.items === 1 ? '' : 's' }} to this server<template v-if="result.moved.sessions"> with {{ result.moved.sessions }} saved session{{ result.moved.sessions === 1 ? '' : 's' }}</template>.</p>
        <p v-if="result.uploaded">Uploaded {{ result.uploaded }} position{{ result.uploaded === 1 ? '' : 's' }} from this phone.</p>
        <p v-if="result.pulled.length">Updated from the server: {{ result.pulled.join(', ') }}.</p>
        <p v-for="f in result.failed" :key="f.title" class="text-error">Couldn’t upload {{ f.title }}: {{ f.error }}</p>
      </div>
    </template>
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
      return this.plan?.oldAddresses?.join(', ') || 'another server'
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
      const s = parts.join(' and ')
      return s.charAt(0).toUpperCase() + s.slice(1)
    }
  },
  methods: {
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
      this.applying = true
      try {
        this.result = await this.$serverMove.apply(this.plan)
        this.$toast.success('Moved to this server')
        this.plan = null
        // Show what's left (should be nothing, or books this server doesn't have)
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
