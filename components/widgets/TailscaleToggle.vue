<template>
  <button
    v-if="installed"
    type="button"
    class="relative mx-1 h-8 px-2 rounded-full flex items-center gap-1.5 border transition-all active:scale-95"
    :class="pillClass"
    :aria-label="connected ? 'Tailscale is on. Tap to turn it off.' : 'Tailscale is off. Tap to turn it on.'"
    :disabled="busy"
    @click="toggle"
  >
    <span v-if="busy" class="lib-spinner small" aria-hidden="true" />
    <span v-else class="abs-live-dot flex-none" :style="{ backgroundColor: connected ? '#4CAF50' : 'rgb(var(--color-fg-muted))' }" :class="{ 'opacity-40': !connected }" />
    <span class="material-symbols text-lg leading-none" :class="{ fill: connected }">{{ connected ? 'vpn_lock' : 'vpn_key_off' }}</span>
  </button>
</template>

<script>
/** App-bar pill that turns Tailscale on or off, so the server can be reached only while it's needed */
export default {
  data() {
    return { timer: null, toggling: false }
  },
  watch: {
    // Switched on in the Tailscale app or its notification: sync too
    connected(now, before) {
      if (now && !before && !this.toggling) this.$eventBus.$emit('tailscale-connected')
    }
  },
  computed: {
    installed() {
      return this.$store.state.tailscale.installed
    },
    connected() {
      return this.$store.state.tailscale.connected
    },
    busy() {
      return this.$store.state.tailscale.busy
    },
    pillClass() {
      if (this.busy) return 'border-warning/50 bg-warning/15 text-warning'
      if (this.connected) return 'border-success/50 bg-success/15 text-success'
      return 'border-border/70 bg-bg/40 text-fg-muted opacity-80'
    }
  },
  methods: {
    async toggle() {
      await this.$hapticsImpact()
      const turningOn = !this.connected
      this.toggling = true
      const ok = await this.$tailscale.toggle().finally(() => (this.toggling = false))
      if (!ok) {
        this.$toast.error(turningOn ? 'Tailscale didn’t connect. Open the Tailscale app to check it’s signed in.' : 'Tailscale didn’t turn off. Try again from the Tailscale app.')
        return
      }
      this.$toast.info(turningOn ? 'Tailscale is on' : 'Tailscale is off')
      if (turningOn) this.$eventBus.$emit('tailscale-connected')
    },
    check() {
      if (!document.hidden && !this.busy) this.$tailscale.refresh()
    }
  },
  mounted() {
    this.$tailscale.refresh()
    // Also catches Tailscale being switched in its own app or notification
    this.timer = setInterval(this.check, 5000)
    document.addEventListener('visibilitychange', this.check)
  },
  beforeDestroy() {
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.check)
  }
}
</script>
