<template>
  <div class="w-full h-full flex flex-col bg-bg">
    <div class="flex-none bg-bg border-b border-border/70">
      <div class="flex items-center gap-2 px-4 pt-3 pb-1.5 min-h-12">
        <div class="flex items-center gap-2 flex-grow min-w-0">
          <h1 class="lib-serif text-xl font-semibold truncate">{{ title }}</h1>
          <span
            v-if="online === true && (!health || health.librarian !== false)"
            class="w-2 h-2 rounded-full flex-none"
            style="background: #4caf50"
            title="Server connected"
            aria-hidden="true"
          />
        </div>
        <slot name="actions" />
      </div>
      <nav class="flex px-2 pb-1.5 gap-1" aria-label="Librarian sections">
        <nuxt-link
          v-for="t in tabs"
          :key="t.id"
          :to="t.to"
          replace
          class="relative flex-1 flex flex-col items-center py-1.5 rounded-xl text-xs transition-colors"
          :class="t.id === tab ? 'text-fg font-semibold' : 'text-fg-muted'"
          :style="t.id === tab ? { background: 'var(--abs-surface-2)' } : null"
          :aria-current="t.id === tab ? 'page' : null"
        >
          <span class="material-symbols text-xl leading-none" :class="t.id === tab ? 'fill lib-text-want' : ''">{{ t.icon }}</span>
          <span class="mt-0.5 leading-tight">{{ t.label }}</span>
          <span
            v-if="t.id === 'requests' && openCount"
            class="absolute top-0.5 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full text-xxs leading-4 text-center font-semibold lib-badge"
            :aria-label="`${openCount} open`"
          >
            {{ openCount }}
          </span>
        </nuxt-link>
      </nav>
    </div>

    <div ref="scroller" class="flex-grow overflow-y-auto overflow-x-hidden pb-10">
      <!-- Can't reach the server. Not blocking: whatever was loaded stays below. -->
      <div v-if="!signedIn || online === false" class="mx-4 mt-3 p-4 abs-card" role="status">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-full flex-none flex items-center justify-center" style="background: var(--lib-want-soft)">
            <span class="material-symbols text-2xl lib-text-want">cloud_off</span>
          </div>
          <div class="flex-grow min-w-0">
            <p class="font-semibold">{{ signedIn ? 'Can’t reach your server' : 'Not connected to your server' }}</p>
            <p class="text-sm text-fg-muted mt-0.5">{{ offlineText }}</p>
            <div class="flex flex-wrap gap-2 mt-3">
              <button v-if="tailscaleOff" type="button" class="lib-btn small primary" :disabled="reconnecting" @click="reconnect(true)">
                <span v-if="reconnecting" class="lib-spinner small" aria-hidden="true" />
                <span v-else class="material-symbols">vpn_lock</span>
                {{ reconnecting ? 'Connecting…' : 'Turn on Tailscale' }}
              </button>
              <button type="button" class="lib-btn small" :disabled="reconnecting" @click="reconnect(false)">
                {{ reconnecting && !tailscaleOff ? 'Trying…' : 'Try again' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Finding books is paused on the server (e.g. its VPN is down). Listening is fine. -->
      <div v-else-if="health && health.librarian === false" class="mx-4 mt-3 px-3.5 py-3 abs-card border-l-4 lib-border-want text-sm flex items-start gap-2.5" role="status">
        <span class="material-symbols text-lg lib-text-want flex-none mt-0.5">pause_circle</span>
        <span>Finding new audiobooks is paused on your server for now. Listening isn’t affected, and your requests carry on when it’s back.</span>
      </div>

      <slot />
    </div>
  </div>
</template>

<script>
/**
 * The Librarian screens' frame: title, tabs, and the server banners. Emits:
 * - retry: the server is back (or you're now signed in), reload
 * - poll: every 10 s while `poll` is set and the screen is visible, and when the app comes back to the front
 */
export default {
  props: {
    title: String,
    tab: String,
    /** Something on this screen is changing on its own (e.g. downloading) */
    poll: Boolean
  },
  data() {
    return {
      reconnecting: false,
      retryTimer: null,
      pollTimer: null,
      healthTimer: null,
      tabs: [
        { id: 'find', label: 'Find', icon: 'search', to: '/librarian' },
        { id: 'requests', label: 'Requests', icon: 'download', to: '/librarian/requests' },
        { id: 'following', label: 'Following', icon: 'bookmarks', to: '/librarian/following' },
        { id: 'notifications', label: 'Alerts', icon: 'notifications', to: '/librarian/notifications' }
      ]
    }
  },
  computed: {
    signedIn() {
      return !!this.$store.state.user.user && !!this.$store.state.user.serverConnectionConfig
    },
    online() {
      return this.$store.state.librarian.online
    },
    health() {
      return this.$store.state.librarian.health
    },
    openCount() {
      return this.$store.getters['librarian/openCount']
    },
    tailscaleOff() {
      const t = this.$store.state.tailscale
      return t.installed && !t.connected
    },
    offlineText() {
      if (this.tailscaleOff) return 'Tailscale is off, and your server is only reachable through it.'
      if (!this.signedIn) return 'The app hasn’t been able to sign in to your server yet.'
      return 'The connection may have dropped. Anything already loaded is still shown below.'
    }
  },
  watch: {
    poll() {
      this.schedulePoll()
    },
    online(now, before) {
      if (now && before === false) this.retrySoon()
    },
    signedIn(now) {
      if (now) {
        this.checkHealth()
        this.retrySoon()
      }
    }
  },
  methods: {
    /** Several things can say the server is back at once: reload once */
    retrySoon() {
      clearTimeout(this.retryTimer)
      this.retryTimer = setTimeout(() => this.$emit('retry'), 100)
    },
    schedulePoll() {
      clearInterval(this.pollTimer)
      this.pollTimer = null
      if (this.poll && !document.hidden) this.pollTimer = setInterval(() => !document.hidden && this.$emit('poll'), 10000)
    },
    checkHealth() {
      if (this.signedIn && !document.hidden) this.$librarian.loadHealth().catch(() => {})
    },
    onVisibility() {
      if (document.hidden) {
        clearInterval(this.pollTimer)
        this.pollTimer = null
        return
      }
      this.checkHealth()
      if (this.signedIn) this.$emit('poll')
      this.schedulePoll()
    },
    async reconnect(turnOnTailscale, quiet = false) {
      if (this.reconnecting) return
      this.reconnecting = true
      try {
        await this.$librarian.reconnect({ turnOnTailscale })
        this.retrySoon()
      } catch (error) {
        if (!quiet) this.$toast.error(error.message)
      } finally {
        this.reconnecting = false
      }
    },
    /** Tailscale was switched on elsewhere (app bar, its own app) */
    onTailscaleConnected() {
      if (!this.signedIn || this.online === false) this.reconnect(false, true)
    },
    scrollTop() {
      if (this.$refs.scroller) this.$refs.scroller.scrollTop = 0
    }
  },
  mounted() {
    this.$eventBus.$on('tailscale-connected', this.onTailscaleConnected)
    document.addEventListener('visibilitychange', this.onVisibility)
    this.$tailscale.refresh()
    this.checkHealth()
    this.healthTimer = setInterval(this.checkHealth, 60000)
    this.schedulePoll()
  },
  beforeDestroy() {
    this.$eventBus.$off('tailscale-connected', this.onTailscaleConnected)
    document.removeEventListener('visibilitychange', this.onVisibility)
    clearInterval(this.pollTimer)
    clearInterval(this.healthTimer)
    clearTimeout(this.retryTimer)
  }
}
</script>
