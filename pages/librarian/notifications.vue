<template>
  <librarian-page title="Notifications" tab="notifications" @retry="load">
    <template #actions>
      <span v-if="n" class="abs-pill" :class="n.enabled ? 'success' : ''">
        <span class="material-symbols text-sm leading-none">{{ n.enabled ? 'notifications_active' : 'notifications_off' }}</span>
        {{ n.enabled ? 'On' : 'Paused' }}
      </span>
    </template>

    <!-- Skeleton loader -->
    <div v-if="!n && loading" class="px-4 mt-4 space-y-3">
      <div class="abs-card p-4 space-y-3">
        <div class="abs-skel h-5 w-1/2" />
        <div class="abs-skel h-3 w-full" />
        <div class="abs-skel h-10 w-full" />
        <div class="abs-skel h-10 w-full" />
      </div>
    </div>

    <template v-else-if="n">
      <section class="mx-4 mt-4 p-4 abs-card">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-xl flex-none flex items-center justify-center" style="background: var(--lib-want-soft)">
            <span class="material-symbols text-xl lib-text-want">notifications_active</span>
          </div>
          <div class="flex-grow min-w-0">
            <h2 class="lib-serif text-lg font-semibold leading-snug">Get alerts on this phone</h2>
            <p class="text-xs text-fg-muted mt-1 leading-relaxed">Delivered via the free ntfy app — works even with Tailscale off and this app closed. Your feed is private to you.</p>
          </div>
        </div>

        <ol class="mt-4 space-y-1">
          <li class="flex items-center gap-3 py-2.5 border-t border-border/60">
            <span class="lib-step" :class="{ done: ntfyInstalled }" aria-hidden="true">{{ ntfyInstalled ? '✓' : '1' }}</span>
            <span class="flex-grow text-sm">{{ ntfyInstalled ? 'ntfy app installed' : 'Install the ntfy app' }}</span>
            <button v-if="!ntfyInstalled" type="button" class="lib-btn small pill" @click="install">Get ntfy</button>
          </li>
          <li class="flex items-center gap-3 py-2.5 border-t border-border/60">
            <span class="lib-step" aria-hidden="true">2</span>
            <span class="flex-grow text-sm min-w-0">
              Subscribe to your feed
              <span class="block text-xs text-fg-muted">Opens ntfy with your feed pre-filled. Tap Subscribe there.</span>
            </span>
            <button type="button" class="lib-btn small primary pill flex-none" :disabled="busy" @click="subscribe">Open ntfy</button>
          </li>
          <li class="flex items-center gap-3 py-2.5 border-t border-border/60">
            <span class="lib-step" aria-hidden="true">3</span>
            <span class="flex-grow text-sm min-w-0">
              Check it works
              <span class="block text-xs text-fg-muted">{{ testHint }}</span>
            </span>
            <button type="button" class="lib-btn small pill flex-none" :disabled="busy || !n.enabled" @click="test">Test</button>
          </li>
        </ol>

        <p v-if="otherClick" class="text-xs text-fg-muted mt-2 pt-2 border-t border-border/60 break-words">
          Tapping a notification opens “{{ n.click_template }}”, not this app.
          <button type="button" class="lib-text-want font-semibold ml-1" :disabled="busy" @click="save({ click_template: CLICK_TEMPLATE })">Open this app instead</button>
        </p>
      </section>

      <h2 class="lib-section mt-2">Notify me</h2>
      <div :key="rev" class="mx-4 abs-card overflow-hidden divide-y divide-border/60">
        <label class="flex items-center gap-3 px-4 py-3.5 cursor-pointer">
          <span class="flex-grow">
            <span class="block text-sm font-medium">Enable notifications</span>
            <span class="block text-xs text-fg-muted">{{ n.enabled ? 'On · alerts are active' : 'Off · nothing is sent' }}</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="n.enabled" :disabled="busy" @change="save({ enabled: $event.target.checked })" />
        </label>
        <label v-for="e in events" :key="e.key" class="flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-opacity" :class="{ 'opacity-45': !n.enabled }">
          <span class="flex-grow">
            <span class="block text-sm font-medium">{{ e.label }}</span>
            <span class="block text-xs text-fg-muted">{{ e.hint }}</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="n[e.key]" :disabled="busy || !n.enabled" @change="save({ [e.key]: $event.target.checked })" />
        </label>
      </div>
      <p class="px-5 pt-2 text-xs text-fg-muted">You also hear when a series or author you follow gets new books requested.</p>

      <h2 class="lib-section mt-2">Your feed</h2>
      <div class="mx-4 abs-card p-4">
        <p class="text-xs text-fg-muted leading-relaxed">Anyone with your feed’s link could read your notifications. If it might have leaked, generate a new one and subscribe again.</p>
        <div class="flex flex-wrap gap-2 mt-3">
          <button v-if="feedTopic" type="button" class="lib-btn small pill" :disabled="busy" @click="copyFeed">
            <span class="material-symbols">content_copy</span>Copy topic
          </button>
          <button type="button" class="lib-btn small danger pill" :disabled="busy" @click="rotate">
            <span class="material-symbols">autorenew</span>New feed link
          </button>
        </div>
      </div>
    </template>
  </librarian-page>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { Clipboard } from '@capacitor/clipboard'
import { CLICK_TEMPLATE } from '@/plugins/librarian'
import { toMs } from '@/utils/librarian'

const EVENTS = [
  { key: 'on_ready', label: 'Ready to listen', hint: 'Tap the alert to open the book directly' },
  { key: 'on_not_found', label: 'Still looking', hint: 'Once per request, when nothing’s been found yet' },
  { key: 'on_failed', label: 'Download problem', hint: 'Once per request while your server tries another' }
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
    feedTopic() {
      return this.n?.subscribe_url || this.n?.ntfy_topic || ''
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
      return this.testItemId ? 'Tapping the test opens a book in this app.' : 'A test alert arrives in a few seconds.'
    }
  },
  methods: {
    async load() {
      this.checkNtfy()
      if (!this.$librarian.signedIn) return
      this.loading = true
      try {
        const me = await this.$librarian.loadMe()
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
      if (!document.hidden) this.checkNtfy()
    },
    async save(patch) {
      await this.$hapticsImpact()
      this.busy = true
      try {
        await this.$librarian.saveNotifications(patch)
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server, so nothing changed.' : error.message)
        this.rev++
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
    async copyFeed() {
      if (!this.feedTopic) return
      try {
        await Clipboard.write({ string: this.feedTopic })
        this.$toast.success('Copied feed topic to clipboard')
      } catch {
        this.$toast.error('Couldn’t copy to clipboard')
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
