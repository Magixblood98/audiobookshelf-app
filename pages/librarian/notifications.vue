<template>
  <librarian-page title="Notifications" tab="notifications" @retry="load">
    <p v-if="!n && loading" class="py-8 text-center text-fg-muted">Loading…</p>
    <template v-else-if="n">
      <section class="mx-4 mt-4 p-4 rounded-2xl bg-bg-hover/40">
        <h2 class="lib-serif text-lg font-semibold">Get them on this phone</h2>
        <p class="text-sm text-fg-muted mt-1">Notifications come through the free ntfy app. It delivers them straight away, even with Tailscale off, and this app doesn’t have to stay open. Your feed is private to you.</p>
        <ol class="mt-3">
          <li class="flex items-center gap-3 py-2.5 border-t border-border">
            <span class="lib-step" :class="{ done: ntfyInstalled }" aria-hidden="true">{{ ntfyInstalled ? '✓' : '1' }}</span>
            <span class="flex-grow text-sm">{{ ntfyInstalled ? 'The ntfy app is installed' : 'Install the ntfy app' }}</span>
            <button v-if="!ntfyInstalled" type="button" class="lib-btn small" @click="install">Get ntfy</button>
          </li>
          <li class="flex items-center gap-3 py-2.5 border-t border-border">
            <span class="lib-step" aria-hidden="true">2</span>
            <span class="flex-grow text-sm">
              Subscribe to your feed
              <span class="block text-xs text-fg-muted">ntfy opens with your feed filled in. Tap Subscribe there.</span>
            </span>
            <button type="button" class="lib-btn small primary" :disabled="busy" @click="subscribe">Open ntfy</button>
          </li>
          <li class="flex items-center gap-3 py-2.5 border-t border-border">
            <span class="lib-step" aria-hidden="true">3</span>
            <span class="flex-grow text-sm">
              Check it works
              <span class="block text-xs text-fg-muted">{{ testHint }}</span>
            </span>
            <button type="button" class="lib-btn small" :disabled="busy || !n.enabled" @click="test">Send a test</button>
          </li>
        </ol>
        <p v-if="otherClick" class="text-xs text-fg-muted mt-2 break-words">
          Tapping a notification opens “{{ n.click_template }}”, not this app.
          <button type="button" class="lib-text-want font-semibold" :disabled="busy" @click="save({ click_template: CLICK_TEMPLATE })">Open this app instead</button>
        </p>
      </section>

      <h2 class="lib-section mt-2">Notify me</h2>
      <div :key="rev" class="border-t border-border">
        <label class="flex items-center gap-3 px-4 py-3 border-b border-border">
          <span class="flex-grow">
            <span class="block">Notifications</span>
            <span class="block text-xs text-fg-muted">{{ n.enabled ? 'On' : 'Off: nothing is sent' }}</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="n.enabled" :disabled="busy" @change="save({ enabled: $event.target.checked })" />
        </label>
        <label v-for="e in events" :key="e.key" class="flex items-center gap-3 px-4 py-3 border-b border-border" :class="{ 'opacity-50': !n.enabled }">
          <span class="flex-grow">
            <span class="block">{{ e.label }}</span>
            <span class="block text-xs text-fg-muted">{{ e.hint }}</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="n[e.key]" :disabled="busy || !n.enabled" @change="save({ [e.key]: $event.target.checked })" />
        </label>
      </div>
      <p class="px-4 pt-2 text-xs text-fg-muted">You also hear when a series or author you follow gets new books requested.</p>

      <h2 class="lib-section mt-4">Your feed</h2>
      <div class="px-4">
        <p class="text-sm text-fg-muted">Anyone with your feed’s link could read your notifications. If it might have got out, make a new one, subscribe again with Open ntfy, and remove the old feed in ntfy.</p>
        <button type="button" class="lib-btn small mt-3" :disabled="busy" @click="rotate">Make a new feed link</button>
      </div>
    </template>
  </librarian-page>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { CLICK_TEMPLATE } from '@/plugins/librarian'
import { toMs } from '@/utils/librarian'

const EVENTS = [
  { key: 'on_ready', label: 'Ready to listen', hint: 'Tap it to open the book' },
  { key: 'on_not_found', label: 'Still looking', hint: 'Once per request, when nothing’s been found yet' },
  { key: 'on_failed', label: 'Download problem', hint: 'Once per request. Your server tries another download on its own.' }
]

/** Notification settings, and setting them up in the ntfy app */
export default {
  data() {
    return { loading: false, busy: false, ntfyInstalled: false, rev: 0, events: EVENTS, CLICK_TEMPLATE }
  },
  computed: {
    n() {
      return this.$store.state.librarian.me?.notifications || null
    },
    otherClick() {
      return !!this.n?.click_template && this.n.click_template !== CLICK_TEMPLATE
    },
    /** A book for the test notification to open: the latest that arrived, else the last one streamed here */
    testItemId() {
      const ready = (this.$store.state.librarian.done || []).find((r) => r.state === 'ready' && r.library_item_id)
      if (ready) return ready.library_item_id
      const log = (this.$store.state.listening?.log || []).filter((e) => e.itemId && !String(e.itemId).startsWith('local'))
      log.sort((a, b) => toMs(b.lastAt) - toMs(a.lastAt))
      return log[0]?.itemId || null
    },
    testHint() {
      return this.testItemId ? 'Tapping the test opens a book in this app.' : 'A test notification arrives in a few seconds.'
    }
  },
  methods: {
    async load() {
      this.checkNtfy()
      if (!this.$librarian.signedIn) return
      this.loading = true
      try {
        const me = await this.$librarian.loadMe()
        // Nobody has claimed notification taps yet: make them open this app
        if (me?.notifications && !me.notifications.click_template) this.$librarian.saveNotifications({ click_template: CLICK_TEMPLATE }).catch(() => {})
      } catch (error) {
        if (!error.offline) this.$toast.error(error.message)
      } finally {
        this.loading = false
      }
    },
    async checkNtfy() {
      this.ntfyInstalled = await this.$librarian.ntfyInstalled()
    },
    onVisibility() {
      // Back from installing ntfy or subscribing
      if (!document.hidden) this.checkNtfy()
    },
    async save(patch) {
      this.busy = true
      try {
        await this.$librarian.saveNotifications(patch)
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server, so nothing changed.' : error.message)
        this.rev++ // put the switches back
      } finally {
        this.busy = false
      }
    },
    async install() {
      try {
        await this.$librarian.installNtfy()
      } catch (error) {
        this.$toast.error(error.message)
      }
    },
    async subscribe() {
      this.busy = true
      try {
        const how = await this.$librarian.subscribeInNtfy()
        if (how === 'install') this.$toast.info('Install ntfy, then come back and tap Open ntfy again.')
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server. Try again once it’s back.' : error.message)
      } finally {
        this.busy = false
      }
    },
    async test() {
      this.busy = true
      try {
        await this.$librarian.prepareNotifications()
        await this.$librarian.sendTestNotification(this.testItemId)
        this.$toast.success('Test sent. It should arrive in a few seconds.')
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.busy = false
      }
    },
    async rotate() {
      const { value } = await Dialog.confirm({
        title: 'Make a new feed link?',
        message: 'Your current ntfy subscription stops getting notifications. Then tap Open ntfy to subscribe again, and remove the old feed in ntfy.',
        okButtonTitle: 'Make a new link',
        cancelButtonTitle: 'Cancel'
      })
      if (!value) return
      this.busy = true
      try {
        await this.$librarian.saveNotifications({ rotate_topic: true })
        this.$toast.success('New feed link made. Now tap Open ntfy to subscribe again.')
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.busy = false
      }
    }
  },
  mounted() {
    document.addEventListener('visibilitychange', this.onVisibility)
    this.load()
  },
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.onVisibility)
  }
}
</script>
