<template>
  <div class="hidden" />
</template>

<script>
import { App } from '@capacitor/app'

let launchUrlChecked = false

/**
 * App-wide Librarian upkeep (in the default layout):
 * - opens books from notification links (absseries://item/<id>), including when a link started the app
 * - keeps the open requests fresh for the app bar and menu, and says so when one turns ready while the app is open
 */
export default {
  data() {
    return { timer: null, loadedFor: null }
  },
  computed: {
    signedInTo() {
      return this.$store.state.user.user ? this.$store.getters['user/getServerConnectionConfigId'] : null
    },
    activeCount() {
      return this.$store.getters['librarian/activeCount']
    },
    /** The app is talking to the server right now (so a check won't just time out) */
    serverUp() {
      return !!this.signedInTo && !!this.$store.state.socketConnected
    }
  },
  watch: {
    signedInTo(id, old) {
      if (old && id !== old) this.$store.commit('librarian/reset')
      if (id) this.firstLoad()
      else this.loadedFor = null
    },
    serverUp(up) {
      if (up) this.refresh()
    }
  },
  methods: {
    onUrl(url) {
      this.report(this.$librarian.handleUrl(url))
    },
    onUiReady() {
      this.report(this.$librarian.setUiReady())
    },
    report(promise) {
      if (promise && promise.catch) promise.catch((error) => this.$toast.error(`Couldn’t open the book: ${error.message}`))
    },
    onReady(request) {
      const title = request.book?.title || 'Your audiobook'
      this.$toast.success(`Ready to listen: ${title}. Tap to open it.`, {
        timeout: 10000,
        onClick: () => this.$librarian.openBook(request.library_item_id)
      })
    },
    firstLoad() {
      if (this.loadedFor === this.signedInTo) return
      this.loadedFor = this.signedInTo
      this.$librarian.refreshOpen().catch(() => {})
    },
    /** Librarian screens keep their own lists fresh */
    refresh() {
      if (document.hidden || !this.serverUp || this.$route.path.startsWith('/librarian')) return
      this.$librarian.refreshOpen().catch(() => {})
    },
    /** Every minute while a request is moving */
    tick() {
      if (this.activeCount) this.refresh()
    }
  },
  async mounted() {
    this.$eventBus.$on('url-open', this.onUrl)
    this.$eventBus.$on('abs-ui-ready', this.onUiReady)
    this.$eventBus.$on('librarian-ready', this.onReady)
    document.addEventListener('visibilitychange', this.refresh)
    this.timer = setInterval(this.tick, 60000)
    // Mounted again after start-up, which announces abs-ui-ready only once
    if (!this.$store.state.isFirstLoad) this.onUiReady()
    if (this.signedInTo) this.firstLoad()
    if (!launchUrlChecked) {
      launchUrlChecked = true
      try {
        const launch = await App.getLaunchUrl()
        if (launch?.url) this.onUrl(launch.url)
      } catch (error) {
        console.error('[Librarian] Couldn’t read the launch link', error)
      }
    }
  },
  beforeDestroy() {
    this.$eventBus.$off('url-open', this.onUrl)
    this.$eventBus.$off('abs-ui-ready', this.onUiReady)
    this.$eventBus.$off('librarian-ready', this.onReady)
    document.removeEventListener('visibilitychange', this.refresh)
    clearInterval(this.timer)
  }
}
</script>
