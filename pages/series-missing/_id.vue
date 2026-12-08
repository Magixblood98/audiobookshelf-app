<template>
  <div class="w-full h-full flex flex-col bg-bg relative">
    <!-- Sticky Header -->
    <div class="flex-none bg-bg border-b border-border/70 px-3 pt-3 pb-2.5">
      <div class="flex items-center gap-1">
        <button type="button" class="abs-icon-btn flex-none -ml-1" aria-label="Back" @click="$router.back()">
          <span class="material-symbols text-2xl">arrow_back</span>
        </button>
        <div class="flex-grow min-w-0 px-1">
          <h1 class="lib-serif text-lg font-semibold truncate leading-snug">{{ series.name }}</h1>
          <p v-if="authorName" class="text-xs text-fg-muted truncate">{{ authorName }}</p>
        </div>
        <button type="button" class="abs-icon-btn flex-none" aria-label="Refresh" :disabled="loading" @click="load">
          <span class="material-symbols text-xl" :class="loading ? 'animate-spin opacity-60' : ''">refresh</span>
        </button>
        <button type="button" class="abs-icon-btn flex-none" aria-label="Settings" @click="openSettings">
          <span class="material-symbols text-xl">settings</span>
        </button>
      </div>
    </div>

    <div class="flex-grow overflow-y-auto px-4 py-4 pb-10">
      <!-- Status banner when neither Librarian nor Prowlarr is available -->
      <div v-if="!librarianOnline && !loadingConfig && !loading && !canRequest" class="mb-4 p-4 abs-card border-l-4 border-warning">
        <p class="text-sm font-medium">Can’t request books right now</p>
        <p class="text-xs text-fg-muted mt-1 leading-relaxed">Librarian on your server isn’t reachable. Reconnect to Librarian or configure Prowlarr directly.</p>
        <div class="flex flex-wrap gap-2 mt-3">
          <button type="button" class="lib-btn small primary pill" @click="$router.push('/librarian')">Open Librarian</button>
          <button type="button" class="lib-btn small pill" @click="openSettings">Set up Prowlarr</button>
        </div>
      </div>

      <p v-if="historyError" class="mb-3 px-3.5 py-2.5 abs-card text-xs text-error">Couldn’t read Prowlarr history: {{ historyError }}</p>

      <!-- Loading state -->
      <div v-if="loading" class="space-y-3">
        <div class="abs-card p-4 space-y-3">
          <div class="flex items-center gap-3">
            <span class="lib-spinner lib-text-want" aria-hidden="true" />
            <p class="text-sm font-medium">{{ loadingText || 'Loading series…' }}</p>
          </div>
          <div class="abs-skel h-2.5 w-full rounded-full" />
        </div>
        <div v-for="n in 4" :key="n" class="abs-card p-3 flex items-center gap-3">
          <div class="abs-skel flex-none" style="width: 46px; height: 68px" />
          <div class="flex-grow space-y-2">
            <div class="abs-skel h-4 w-3/4" />
            <div class="abs-skel h-3 w-1/3" />
          </div>
        </div>
      </div>

      <div v-else-if="errorText" class="abs-card p-6 text-center">
        <span class="material-symbols text-4xl text-error opacity-80" aria-hidden="true">error_outline</span>
        <p class="text-sm text-fg mt-2 leading-relaxed">{{ errorText }}</p>
        <div class="flex justify-center gap-2 mt-4">
          <button type="button" class="lib-btn small pill" @click="load">Try again</button>
          <button type="button" class="lib-btn small primary pill" @click="openSettings">Change Audible store</button>
        </div>
      </div>

      <template v-else-if="books.length">
        <!-- Hero completion card -->
        <div class="abs-card p-4">
          <div class="flex items-baseline justify-between gap-2">
            <div>
              <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Series completion</p>
              <p class="text-lg font-semibold mt-0.5">
                <template v-if="counts.missing + counts.requested === 0">Complete series</template>
                <template v-else>{{ counts.owned }} of {{ counts.total }} in library</template>
              </p>
            </div>
            <span class="text-xl font-bold tabular-nums" :class="completionPct === 100 ? 'text-success' : 'lib-text-want'">{{ completionPct }}%</span>
          </div>

          <!-- Segmented completion bar -->
          <div class="h-2.5 w-full rounded-full overflow-hidden flex mt-3" style="background: var(--abs-surface-2)" role="progressbar" :aria-valuenow="completionPct" aria-valuemin="0" aria-valuemax="100">
            <div v-if="ownedPct" class="h-full bg-success transition-all duration-500" :style="{ width: ownedPct + '%' }" />
            <div v-if="requestedPct" class="h-full transition-all duration-500" :style="{ width: requestedPct + '%', background: 'var(--lib-get)' }" />
          </div>

          <!-- Legend pills -->
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-xs text-fg-muted">
            <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-success" />{{ counts.owned }} owned</span>
            <span v-if="counts.requested" class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background: var(--lib-get)" />{{ counts.requested }} requested</span>
            <span v-if="counts.missing" class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-error" />{{ counts.missing }} missing</span>
            <span v-if="counts.upcoming" class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-fg-muted opacity-50" />{{ counts.upcoming }} upcoming</span>
          </div>

          <!-- Actions row -->
          <div class="flex flex-wrap gap-2 mt-4">
            <button
              v-if="counts.missing && canRequest"
              type="button"
              class="lib-btn primary flex-grow"
              :disabled="requestingAll"
              @click="requestAllMissing"
            >
              <span v-if="requestingAll" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">playlist_add</span>
              {{ requestingAll ? batchProgressText : `Request missing (${counts.missing})` }}
            </button>

            <button
              v-if="librarianOnline"
              type="button"
              class="lib-btn pill lib-follow"
              :class="{ on: !!seriesFollow }"
              :disabled="followBusy"
              @click="toggleSeriesFollow"
            >
              <span v-if="followBusy" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">{{ seriesFollow ? 'check' : 'bookmark_add' }}</span>
              {{ seriesFollow ? 'Following' : 'Follow series' }}
            </button>
          </div>

          <p v-if="librarianOnline" class="mt-2.5 text-xxs text-fg-muted flex items-center gap-1">
            <span class="material-symbols text-sm lib-text-want">local_library</span>
            Requests go straight to Librarian on your server.
          </p>
        </div>

        <!-- Interactive filter chips -->
        <div class="abs-chips mt-4 pb-1">
          <button v-for="f in filterTabs" :key="f.id" type="button" class="abs-pill" :class="{ on: filter === f.id }" @click="filter = f.id">
            <span>{{ f.label }}</span>
            <span class="opacity-65 text-xs">{{ f.count }}</span>
          </button>
        </div>

        <!-- Book list -->
        <div class="mt-3 space-y-2.5">
          <div
            v-for="book in filteredBooks"
            :key="book.asin"
            class="abs-card abs-card-interactive flex items-center gap-3 p-3"
            :class="{ 'opacity-65': book.status === 'upcoming' }"
          >
            <div class="flex-none cursor-pointer" @click="openBook(book)">
              <librarian-cover :cover="book.cover" :title="book.title" />
            </div>
            <div class="flex-grow min-w-0 cursor-pointer" @click="openBook(book)">
              <div class="flex items-center gap-1.5">
                <span v-if="book.sequence" class="px-1.5 py-0.5 rounded text-xxs font-semibold flex-none" style="background: var(--abs-surface-2)">#{{ book.sequence }}</span>
                <p class="lib-serif text-[15px] font-semibold leading-snug truncate">{{ book.title }}</p>
              </div>
              <p class="text-xs mt-1 flex items-center gap-1" :class="statusColor(book.status)">
                <span class="material-symbols text-sm leading-none" :class="{ fill: book.status === 'owned' }">{{ statusIcon(book.status) }}</span>
                <span class="truncate">{{ statusText(book) }}</span>
              </p>
              <div
                v-if="book.status === 'requested' && book.requestedInfo && book.requestedInfo.state === 'downloading'"
                class="lib-bar"
              >
                <i :style="{ width: Math.max(3, Math.round(book.requestedInfo.progress || 0)) + '%' }" />
              </div>
            </div>
            <div class="flex-none">
              <button
                v-if="book.status === 'missing' && canRequest"
                type="button"
                class="lib-btn small primary pill"
                :disabled="requestingAsin === book.asin || requestingAll"
                @click.stop="requestOne(book)"
              >
                <span v-if="requestingAsin === book.asin" class="lib-spinner small" aria-hidden="true" />
                <span v-else class="material-symbols text-base leading-none">download</span>
                {{ requestingAsin === book.asin ? 'Sending' : 'Get' }}
              </button>
              <button v-else-if="book.status === 'requested' && book.librarianRequestId" type="button" class="abs-icon-btn" aria-label="View request" @click.stop="openBook(book)">
                <span class="material-symbols text-xl lib-text-get">chevron_right</span>
              </button>
              <button v-else-if="book.status === 'requested' && prowlarrConfigured && !librarianOnline" type="button" class="abs-icon-btn" aria-label="Pick another release" @click.stop="openReleasePicker(book)">
                <span class="material-symbols text-xl">refresh</span>
              </button>
              <button v-else-if="book.status === 'owned'" type="button" class="abs-icon-btn" aria-label="Open book" @click.stop="openBook(book)">
                <span class="material-symbols text-xl text-success fill">check_circle</span>
              </button>
            </div>
          </div>
        </div>

        <p class="text-xxs text-fg-muted mt-5 text-center leading-relaxed">
          Series catalog from Audible ({{ config.audibleRegion.toUpperCase() }}).
        </p>
      </template>
    </div>

    <!-- Release picker bottom sheet (Prowlarr fallback) -->
    <div v-if="picker.book" class="fixed inset-0 z-50 bg-black/70 flex items-end" @click.self="closePicker">
      <div class="w-full abs-sheet rounded-t-3xl flex flex-col" style="max-height: 82vh">
        <div class="abs-sheet-handle" />
        <div class="flex items-center px-4 py-2.5 border-b border-border/60">
          <div class="flex-grow min-w-0 pr-2">
            <p class="text-xxs uppercase tracking-wider text-fg-muted font-semibold">Pick a release</p>
            <p class="lib-serif font-semibold truncate">{{ picker.book.title }}</p>
          </div>
          <button type="button" class="abs-icon-btn flex-none" aria-label="Close" @click="closePicker">
            <span class="material-symbols text-xl">close</span>
          </button>
        </div>
        <div class="overflow-y-auto flex-grow p-3 space-y-2">
          <div v-if="picker.loading" class="py-10 flex flex-col items-center gap-3">
            <span class="lib-spinner lib-text-want" />
            <p class="text-xs text-fg-muted">Searching Prowlarr indexers…</p>
          </div>
          <p v-else-if="picker.error" class="p-4 text-error text-sm">{{ picker.error }}</p>
          <p v-else-if="!picker.releases.length" class="p-6 text-center text-sm text-fg-muted">No releases found on your indexers.</p>
          <template v-else>
            <div
              v-for="release in visibleReleases"
              :key="release.indexerId + release.guid"
              class="abs-card abs-card-interactive p-3 cursor-pointer"
              :class="release.score < 0 ? 'opacity-60' : ''"
              @click="confirmGrab(release)"
            >
              <p class="text-sm font-medium break-words leading-snug">{{ release.title }}</p>
              <div class="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-fg-muted">
                <span class="abs-pill" style="height: 24px; font-size: 11px">{{ release.indexer }}</span>
                <span class="abs-pill" style="height: 24px; font-size: 11px">{{ $bytesPretty(release.size || 0) }}</span>
                <span v-if="release.protocol === 'torrent'" class="abs-pill" :class="(release.seeders || 0) > 0 ? 'success' : 'warning'" style="height: 24px; font-size: 11px">
                  {{ release.seeders || 0 }} seeders
                </span>
                <span v-else class="abs-pill get" style="height: 24px; font-size: 11px">Usenet</span>
                <span v-if="release.score < 0" class="text-warning text-xxs ml-1">Title mismatch</span>
              </div>
            </div>
            <button v-if="hiddenReleaseCount" type="button" class="lib-btn quiet block text-xs" @click="picker.showAll = true">
              Show {{ hiddenReleaseCount }} non-matching results
            </button>
          </template>
        </div>
      </div>
    </div>

    <!-- Settings bottom sheet -->
    <div v-if="showSettings" class="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center" @click.self="showSettings = false">
      <div class="w-full sm:max-w-md abs-sheet rounded-t-3xl sm:rounded-2xl p-5 pb-6">
        <div class="abs-sheet-handle sm:hidden" />
        <div class="flex items-center justify-between mb-4">
          <h2 class="lib-serif text-lg font-semibold">Series request settings</h2>
          <button type="button" class="abs-icon-btn -mr-1" aria-label="Close" @click="showSettings = false">
            <span class="material-symbols text-xl">close</span>
          </button>
        </div>

        <div class="space-y-3.5">
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">Audible catalog store</label>
            <select v-model="settingsForm.audibleRegion" class="lib-input">
              <option v-for="region in audibleRegions" :key="region" :value="region">Audible {{ region.toUpperCase() }}</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">Prowlarr address (fallback)</label>
            <input v-model="settingsForm.prowlarrUrl" type="url" class="lib-input" placeholder="http://100.x.y.z:9696" />
          </div>
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">Prowlarr API key</label>
            <input v-model="settingsForm.prowlarrApiKey" type="password" class="lib-input" placeholder="From Prowlarr → Settings → General" />
          </div>
        </div>

        <p v-if="testResult" class="text-xs mt-3 px-3 py-2 rounded-xl" :class="testResult.ok ? 'bg-success/15 text-success' : 'bg-error/15 text-error'">{{ testResult.text }}</p>

        <div class="flex items-center gap-2 mt-5">
          <button type="button" class="lib-btn small pill" :disabled="testing || !settingsForm.prowlarrUrl || !settingsForm.prowlarrApiKey" @click="testSettings">
            <span v-if="testing" class="lib-spinner small" aria-hidden="true" />Test
          </button>
          <div class="flex-grow" />
          <button type="button" class="lib-btn small pill" @click="showSettings = false">Cancel</button>
          <button type="button" class="lib-btn small primary pill" @click="saveSettings">Save</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { AUDIBLE_REGIONS, getConfig, saveConfig, isProwlarrConfigured, testProwlarr, findAudibleSeriesAsin, getAudibleSeriesBooks, buildSeriesStatus, searchProwlarr, grabRelease, requestViaLibrarian, normalizeTitle } from '@/utils/seriesRequests'

export default {
  async asyncData({ params, app, store, redirect, route }) {
    if (!store.state.user.user) {
      return redirect(`/connect?redirect=${route.path}`)
    }
    const series = await app.$nativeHttp.get(`/api/series/${params.id}`).catch((error) => {
      console.error('Failed', error)
      return false
    })
    if (!series) {
      return redirect('/oops?message=Series not found')
    }
    return { series }
  },
  data() {
    return {
      config: { prowlarrUrl: '', prowlarrApiKey: '', audibleRegion: 'us' },
      loadingConfig: true,
      librarianOnline: false,
      loading: false,
      loadingText: '',
      errorText: '',
      historyError: null,
      authorName: '',
      ownedBooks: [],
      books: [],
      counts: { total: 0, owned: 0, missing: 0, requested: 0, upcoming: 0 },
      filter: 'all',
      requestingAll: false,
      batchProgress: { done: 0, total: 0 },
      requestingAsin: null,
      followBusy: false,
      picker: { book: null, loading: false, error: '', releases: [], showAll: false },
      showSettings: false,
      settingsForm: {},
      testing: false,
      testResult: null
    }
  },
  computed: {
    prowlarrConfigured() {
      return isProwlarrConfigured(this.config)
    },
    canRequest() {
      return this.librarianOnline || this.prowlarrConfigured
    },
    audibleRegions() {
      return Object.keys(AUDIBLE_REGIONS)
    },
    completionPct() {
      if (!this.counts.total) return 0
      return Math.min(100, Math.round((this.counts.owned / this.counts.total) * 100))
    },
    ownedPct() {
      if (!this.counts.total) return 0
      return Math.min(100, (this.counts.owned / this.counts.total) * 100)
    },
    requestedPct() {
      if (!this.counts.total) return 0
      return Math.min(100 - this.ownedPct, (this.counts.requested / this.counts.total) * 100)
    },
    batchProgressText() {
      if (!this.batchProgress.total) return 'Requesting…'
      return `Requesting ${this.batchProgress.done} of ${this.batchProgress.total}…`
    },
    seriesFollow() {
      const follows = this.$store.state.librarian.follows || []
      const target = normalizeTitle(this.series.name)
      return follows.find((f) => f.scope === 'series' && normalizeTitle(f.series) === target) || null
    },
    filterTabs() {
      return [
        { id: 'all', label: 'All', count: this.books.length },
        { id: 'missing', label: 'Missing', count: this.counts.missing },
        { id: 'requested', label: 'Requested', count: this.counts.requested },
        { id: 'owned', label: 'In library', count: this.counts.owned },
        { id: 'upcoming', label: 'Upcoming', count: this.counts.upcoming }
      ].filter((f) => f.id === 'all' || f.count > 0)
    },
    filteredBooks() {
      if (this.filter === 'all') return this.books
      return this.books.filter((b) => b.status === this.filter)
    },
    visibleReleases() {
      if (this.picker.showAll) return this.picker.releases
      const matching = this.picker.releases.filter((r) => r.score >= 0)
      return matching.length ? matching : this.picker.releases
    },
    hiddenReleaseCount() {
      return this.picker.releases.length - this.visibleReleases.length
    }
  },
  methods: {
    statusIcon(status) {
      return { owned: 'check_circle', requested: 'downloading', upcoming: 'event', missing: 'radio_button_unchecked' }[status] || 'help'
    },
    statusText(book) {
      if (book.status === 'owned') return book.libraryItemId || book.requestedInfo?.source !== 'Librarian' ? 'In your library' : 'Added by Librarian'
      if (book.status === 'upcoming') return `Releases ${new Date(book.releaseDate).toLocaleDateString()}`
      if (book.status === 'requested' && book.requestedInfo?.source === 'Librarian') {
        const { state, progress } = book.requestedInfo
        if (state === 'downloading') return `Downloading${progress != null ? ' · ' + Math.round(progress) + '%' : ''}`
        return { not_found: 'Still looking (Librarian)', processing: 'Finishing download', adding: 'Adding to library' }[state] || 'Searching (Librarian)'
      }
      if (book.status === 'requested') {
        const date = book.requestedInfo?.date ? new Date(book.requestedInfo.date).toLocaleDateString() : ''
        return `Requested${date ? ' · ' + date : ''} (${book.requestedInfo?.source})`
      }
      return 'Missing · not requested'
    },
    statusColor(status) {
      return { owned: 'text-success', requested: 'lib-text-get', upcoming: 'text-fg-muted', missing: 'text-error' }[status]
    },
    async fetchOwnedBooks() {
      const owned = []
      const filter = `series.${this.$encode(this.series.id)}`
      let page = 0
      while (true) {
        const payload = await this.$nativeHttp.get(`/api/libraries/${this.series.libraryId}/items?filter=${filter}&limit=100&page=${page}&minified=1`)
        const results = payload?.results || []
        results.forEach((item) => {
          const metadata = item.media?.metadata || {}
          owned.push({
            id: item.id,
            title: metadata.title,
            subtitle: metadata.subtitle || '',
            asin: metadata.asin || null,
            sequence: metadata.series?.sequence || '',
            authorName: metadata.authorName || ''
          })
        })
        page++
        if (!results.length || owned.length >= (payload.total || 0)) break
      }
      return owned
    },
    async load() {
      if (this.loading) return
      this.loading = true
      this.errorText = ''
      this.historyError = null
      this.filter = 'all'
      try {
        this.loadingText = 'Loading your books…'
        this.ownedBooks = await this.fetchOwnedBooks()
        this.authorName = this.ownedBooks.find((b) => b.authorName)?.authorName || ''

        this.loadingText = 'Checking Audible series catalog…'
        const seriesAsin = await findAudibleSeriesAsin(this.config.audibleRegion, this.series.name, this.ownedBooks)
        if (!seriesAsin) {
          this.errorText = `Couldn’t find “${this.series.name}” on Audible ${this.config.audibleRegion.toUpperCase()}. Try another Audible store in settings, or match the books in Audiobookshelf so they have an ASIN.`
          return
        }
        const seriesBooks = await getAudibleSeriesBooks(this.config.audibleRegion, seriesAsin)
        if (!seriesBooks.length) {
          this.errorText = 'Audible returned no books for this series.'
          return
        }

        this.loadingText = 'Checking Librarian…'
        this.librarianOnline = this.$librarian.signedIn && (await this.$librarian.reachable())
        let librarianRequests = null
        if (this.librarianOnline) {
          const [open, done] = await Promise.all([
            this.$librarian.refreshOpen().catch(() => null),
            this.$librarian.loadDone().catch(() => null),
            this.$librarian.loadFollows().catch(() => null)
          ])
          if (open || done) librarianRequests = [...(open || []), ...(done || [])]
        }
        if (this.prowlarrConfigured) this.loadingText = 'Checking Prowlarr…'
        const result = await buildSeriesStatus(this.config, seriesBooks, this.ownedBooks, this.authorName, { librarianRequests, seriesName: this.series.name })
        this.books = result.books
        this.counts = result.counts
        this.historyError = result.historyError
      } catch (error) {
        console.error('[SeriesMissing] Failed to load', error)
        this.errorText = `Failed to load series: ${error.message || error}`
      } finally {
        this.loading = false
      }
    },
    async toggleSeriesFollow() {
      await this.$hapticsImpact()
      const current = this.seriesFollow
      if (!current) {
        const { value } = await Dialog.confirm({
          title: `Follow ${this.series.name}?`,
          message: 'Every released book in the series that isn’t in your library will be requested now, and new ones when they come out.',
          okButtonTitle: 'Follow',
          cancelButtonTitle: 'Cancel'
        })
        if (!value) return
      }
      this.followBusy = true
      try {
        if (current) {
          await this.$librarian.unfollow(current.id)
          this.$toast.info(`Stopped following ${this.series.name}`)
        } else {
          const body = this.ownedBooks[0]?.id
            ? { library_item_id: this.ownedBooks[0].id, scope: 'series' }
            : { scope: 'series', series: this.series.name, author: this.authorName }
          await this.$librarian.follow(body)
          this.$toast.success(`Following ${this.series.name}. Missing books appear in Librarian → Requests shortly.`)
        }
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server.' : error.message)
      } finally {
        this.followBusy = false
      }
    },
    openBook(book) {
      if (book.libraryItemId) this.$router.push(`/item/${book.libraryItemId}`)
      else if (book.librarianRequestId) this.$router.push('/librarian/requests')
    },
    requestOne(book) {
      if (this.librarianOnline) return this.requestLibrarian(book)
      this.openReleasePicker(book)
    },
    async requestLibrarian(book, quiet = false) {
      if (!quiet) await this.$hapticsImpact()
      this.requestingAsin = book.asin
      try {
        const res = await requestViaLibrarian(this.$librarian, book, this.authorName, this.series.name)
        this.markRequestedLibrarian(book, res)
        if (!quiet) this.$toast.success(res.state === 'owned' ? `${book.title} is already in your library` : `Requested ${book.title}. Librarian is looking for it.`)
        return true
      } catch (error) {
        if (quiet) throw error
        this.$toast.error(`Request failed: ${error.message || error}`)
        return false
      } finally {
        this.requestingAsin = null
      }
    },
    markRequestedLibrarian(book, res) {
      const target = this.books.find((b) => b.asin === book.asin)
      if (!target) return
      const status = res.state === 'owned' ? 'owned' : 'requested'
      if (target.status !== status && this.counts[target.status] !== undefined) {
        this.counts[target.status]--
        this.counts[status]++
      }
      target.status = status
      if (status === 'owned') {
        target.libraryItemId = res.libraryItemId || null
        target.requestedInfo = null
      } else {
        target.librarianRequestId = res.requestId
        target.requestedInfo = { source: 'Librarian', state: res.state, requestId: res.requestId }
      }
    },
    async openReleasePicker(book) {
      this.picker = { book, loading: true, error: '', releases: [], showAll: false }
      try {
        this.picker.releases = await searchProwlarr(this.config, book, this.authorName || book.authorName)
      } catch (error) {
        this.picker.error = `Search failed: ${error.message || error}`
      } finally {
        this.picker.loading = false
      }
    },
    closePicker() {
      this.picker = { book: null, loading: false, error: '', releases: [], showAll: false }
    },
    async confirmGrab(release) {
      const book = this.picker.book
      const { value } = await Dialog.confirm({
        title: 'Request book',
        message: `Send "${release.title}" (${this.$bytesPretty(release.size || 0)}) to your download client?`
      })
      if (!value) return
      this.closePicker()
      this.requestingAsin = book.asin
      try {
        await grabRelease(this.config, release, book)
        this.$toast.success(`Requested ${book.title}`)
        this.markRequested(book, release)
      } catch (error) {
        this.$toast.error(`Request failed: ${error.message || error}`)
      } finally {
        this.requestingAsin = null
      }
    },
    markRequested(book, release) {
      const target = this.books.find((b) => b.asin === book.asin)
      if (!target) return
      if (target.status === 'missing') {
        this.counts.missing--
        this.counts.requested++
      }
      target.status = 'requested'
      target.requestedInfo = { source: 'This app', date: new Date().toISOString(), title: release.title }
    },
    async requestAllMissing() {
      const missing = this.books.filter((b) => b.status === 'missing')
      if (!missing.length) return
      const { value } = await Dialog.confirm({
        title: 'Request rest of series',
        message: `${this.librarianOnline ? 'Request these from Librarian, which finds and downloads them' : 'Search Prowlarr and request the best release'} for ${missing.length} missing book${missing.length > 1 ? 's' : ''}?\n\n${missing.map((b) => `${b.sequence ? '#' + b.sequence + ' ' : ''}${b.title}`).join('\n')}`
      })
      if (!value) return

      this.requestingAll = true
      this.batchProgress = { done: 0, total: missing.length }
      const failed = []
      let requested = 0
      for (const book of missing) {
        this.batchProgress.done++
        if (this.librarianOnline) {
          try {
            await this.requestLibrarian(book, true)
            requested++
          } catch (error) {
            failed.push(`${book.title} (${error.message || error})`)
          }
          continue
        }
        this.requestingAsin = book.asin
        try {
          const releases = await searchProwlarr(this.config, book, this.authorName || book.authorName)
          const best = releases.find((r) => r.score >= 0)
          if (!best) {
            failed.push(`${book.title} (no matching release)`)
            continue
          }
          await grabRelease(this.config, best, book)
          this.markRequested(book, best)
          requested++
        } catch (error) {
          failed.push(`${book.title} (${error.message || error})`)
        }
      }
      this.requestingAsin = null
      this.requestingAll = false

      if (requested) this.$toast.success(`Requested ${requested} book${requested > 1 ? 's' : ''}`)
      if (failed.length) {
        await Dialog.alert({
          title: `${failed.length} not requested`,
          message: `${failed.join('\n')}\n\nTap Get on a book to try again.`
        })
      }
    },
    openSettings() {
      this.settingsForm = { ...this.config }
      this.testResult = null
      this.showSettings = true
    },
    async testSettings() {
      this.testing = true
      this.testResult = null
      try {
        const { version, downloadClients } = await testProwlarr(this.settingsForm)
        if (!downloadClients.length) {
          this.testResult = { ok: false, text: `Connected to Prowlarr ${version}, but it has no enabled download client. Add one under Settings → Download Clients so requests have somewhere to go.` }
        } else {
          this.testResult = { ok: true, text: `Connected to Prowlarr ${version}. Requests go to: ${downloadClients.join(', ')}` }
        }
      } catch (error) {
        this.testResult = { ok: false, text: `Couldn’t connect: ${error.message || error}` }
      } finally {
        this.testing = false
      }
    },
    async saveSettings() {
      const regionChanged = this.settingsForm.audibleRegion !== this.config.audibleRegion
      const prowlarrChanged = this.settingsForm.prowlarrUrl !== this.config.prowlarrUrl || this.settingsForm.prowlarrApiKey !== this.config.prowlarrApiKey
      await saveConfig(this.settingsForm)
      this.config = await getConfig()
      this.showSettings = false
      if (regionChanged || prowlarrChanged) this.load()
    }
  },
  async mounted() {
    this.config = await getConfig()
    this.loadingConfig = false
    this.load()
  }
}
</script>
