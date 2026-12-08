<template>
  <div class="w-full h-full flex flex-col bg-bg">
    <!-- Sticky Header -->
    <div class="flex-none bg-bg border-b border-border/70 px-4 pt-3 pb-2.5 flex items-center gap-2">
      <h1 class="lib-serif text-xl font-semibold flex-grow">Active downloads</h1>
      <span v-if="downloadItems.length" class="abs-pill on">{{ downloadItems.length }}</span>
      <button v-if="downloadItems.length" type="button" class="lib-btn small danger pill" :disabled="busyAll" @click="cancelAll">
        <span v-if="busyAll" class="lib-spinner small" aria-hidden="true" />
        Cancel all
      </button>
    </div>

    <div class="flex-grow overflow-y-auto px-4 py-4 pb-10">
      <div v-if="!downloadItems.length" class="abs-card px-6 py-10 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3" style="background: var(--abs-surface-2)">
          <span class="material-symbols text-3xl text-fg-muted opacity-70" aria-hidden="true">download_done</span>
        </div>
        <h2 class="lib-serif text-lg font-semibold">No active downloads</h2>
        <p class="text-sm text-fg-muted mt-1.5">Books downloading to this phone appear here, where you can monitor, retry, or cancel them.</p>
      </div>

      <div v-else class="space-y-3">
        <div v-for="item in downloadItems" :key="item.id" class="abs-card p-3.5">
          <div class="flex items-start gap-3">
            <div class="flex-none cursor-pointer" @click="openBook(item)">
              <librarian-cover :cover="coverOf(item)" :title="item.itemTitle" size="sq" />
            </div>
            <div class="flex-grow min-w-0">
              <p class="lib-serif font-semibold text-[15px] leading-snug truncate cursor-pointer" @click="openBook(item)">
                {{ item.itemTitle || 'Untitled' }}
              </p>
              <p class="text-xs mt-1 flex items-center gap-1.5 font-medium" :class="statusOf(item).color">
                <span v-if="statusOf(item).spinning" class="lib-spinner small" aria-hidden="true" />
                <span v-else class="material-symbols text-base leading-none">{{ statusOf(item).icon }}</span>
                <span>{{ statusOf(item).text }}</span>
              </p>
              <p v-if="bytesText(item)" class="text-xxs text-fg-muted mt-0.5 tabular-nums">
                {{ bytesText(item) }}<template v-if="item.localFolder && item.localFolder.name"> · {{ item.localFolder.name }}</template>
              </p>
            </div>
          </div>

          <!-- Progress bar -->
          <div class="lib-bar" :class="{ indeterminate: isStarting(item) }" role="progressbar" :aria-valuenow="pctOf(item)" aria-valuemin="0" aria-valuemax="100">
            <i :style="{ width: Math.max(pctOf(item) > 0 ? 3 : 0, pctOf(item)) + '%', background: statusOf(item).barColor }" />
          </div>

          <!-- Action buttons -->
          <div class="flex flex-wrap items-center gap-2 mt-3">
            <button type="button" class="lib-btn small primary pill" :disabled="!!busy[item.id] || busyAll" @click="retryItem(item)">
              <span v-if="busy[item.id] === 'retry'" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">refresh</span>
              Retry
            </button>
            <button type="button" class="lib-btn small danger pill" :disabled="!!busy[item.id] || busyAll" @click="cancelItem(item)">
              <span v-if="busy[item.id] === 'cancel'" class="lib-spinner small" aria-hidden="true" />
              <span v-else class="material-symbols">delete_outline</span>
              Cancel &amp; remove
            </button>
            <button
              v-if="(item.downloadItemParts || []).length"
              type="button"
              class="lib-btn small quiet ml-auto text-xs"
              @click="toggleExpand(item.id)"
            >
              {{ expanded[item.id] ? 'Hide files' : `Files (${item.downloadItemParts.length})` }}
            </button>
          </div>

          <!-- Expandable file parts -->
          <div v-if="expanded[item.id]" class="mt-3 pt-2.5 border-t border-border/60 space-y-2">
            <div v-for="part in item.downloadItemParts" :key="part.id" class="flex items-center gap-2.5 text-xs">
              <span class="w-11 flex-none font-mono font-semibold text-right" :class="part.failed ? 'text-error' : part.completed ? 'text-success' : part.waitingForSpace ? 'text-warning' : 'text-fg-muted'">
                <span v-if="part.completed" class="material-symbols text-base leading-none fill align-middle">check_circle</span>
                <span v-else-if="part.failed" class="material-symbols text-base leading-none align-middle">error</span>
                <span v-else-if="part.waitingForSpace" class="material-symbols text-base leading-none align-middle">sd_storage</span>
                <template v-else>{{ Math.round(part.progress || 0) }}%</template>
              </span>
              <p class="flex-grow min-w-0 truncate text-fg-muted">{{ part.filename }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { AbsDownloader } from '@/plugins/capacitor'

export default {
  data() {
    return {
      busy: {},
      busyAll: false,
      expanded: {}
    }
  },
  computed: {
    downloadItems() {
      return this.$store.state.globals.itemDownloads
    }
  },
  methods: {
    coverOf(item) {
      if (!item.libraryItemId) return null
      return this.$store.getters['globals/getLibraryItemCoverSrcById'](item.libraryItemId)
    },
    openBook(item) {
      if (item.libraryItemId) this.$router.push(`/item/${item.libraryItemId}`)
    },
    toggleExpand(id) {
      this.$set(this.expanded, id, !this.expanded[id])
    },
    pctOf(item) {
      const parts = item.downloadItemParts || []
      let total = 0
      let done = 0
      parts.forEach((p) => {
        total += p.completed ? Number(p.bytesDownloaded || 0) : Number(p.fileSize || 0)
        done += Number(p.bytesDownloaded || 0)
      })
      if (!total) return Math.round((item.itemProgress || 0) * 100)
      return Math.min(100, Math.round((done / total) * 100))
    },
    bytesText(item) {
      const parts = item.downloadItemParts || []
      let total = 0
      let done = 0
      parts.forEach((p) => {
        total += Number(p.fileSize || 0)
        done += Number(p.bytesDownloaded || 0)
      })
      if (!total) return ''
      return `${this.$bytesPretty(done)} / ${this.$bytesPretty(total)}`
    },
    isStarting(item) {
      const s = this.statusOf(item)
      return s.spinning && this.pctOf(item) === 0
    },
    statusOf(item) {
      const parts = item.downloadItemParts || []
      if (parts.some((p) => p.failed)) {
        return { text: 'Download failed · tap Retry or Cancel', color: 'text-error', icon: 'error_outline', spinning: false, barColor: '#ff5252' }
      }
      if (parts.some((p) => p.waitingForSpace)) {
        return { text: 'Paused · waiting for free storage', color: 'text-warning', icon: 'sd_storage', spinning: false, barColor: '#fb8c00' }
      }
      const pct = this.pctOf(item)
      if (pct >= 100 || (parts.length && parts.every((p) => p.completed))) {
        return { text: 'Finalizing files…', color: 'text-success', icon: 'check_circle', spinning: true, barColor: '#4caf50' }
      }
      return { text: `Downloading · ${pct}%`, color: 'lib-text-get', icon: 'downloading', spinning: true, barColor: 'var(--lib-get)' }
    },
    async refreshQueue() {
      if (this.$platform === 'ios' || !AbsDownloader.getDownloadItems) return
      try {
        const res = await AbsDownloader.getDownloadItems()
        const items = res?.items || []
        this.$store.commit('globals/clearItemDownloads')
        items.forEach((di) => {
          const parts = di.downloadItemParts || []
          let total = 0
          let done = 0
          parts.forEach((p) => {
            total += p.completed ? Number(p.bytesDownloaded || 0) : Number(p.fileSize || 0)
            done += Number(p.bytesDownloaded || 0)
          })
          di.itemProgress = total > 0 ? Math.min(1, done / total) : 0
          di.episodes = parts.filter((dip) => dip.episode).map((dip) => dip.episode)
          this.$store.commit('globals/addUpdateItemDownload', di)
        })
      } catch (error) {
        console.error('Failed to refresh download queue', error)
      }
    },
    async retryItem(item) {
      await this.$hapticsImpact()
      this.$set(this.busy, item.id, 'retry')
      try {
        const res = await AbsDownloader.retryDownloadItem({ downloadItemId: item.id })
        if (res?.error) this.$toast.error(res.error)
        else this.$toast.info(`Retrying ${item.itemTitle || 'download'}…`)
      } catch (error) {
        this.$toast.error(error?.message || 'Could not retry download')
      } finally {
        this.$delete(this.busy, item.id)
      }
    },
    async cancelItem(item) {
      const { value } = await Dialog.confirm({
        title: 'Cancel download?',
        message: `Remove "${item.itemTitle || 'this download'}" and delete any partial files?`,
        okButtonTitle: 'Cancel & remove',
        cancelButtonTitle: 'Keep'
      })
      if (!value) return
      await this.$hapticsImpact()
      this.$set(this.busy, item.id, 'cancel')
      try {
        await AbsDownloader.cancelDownloadItem({ downloadItemId: item.id })
        this.$store.commit('globals/removeItemDownload', item.id)
        this.$toast.info(`Removed ${item.itemTitle || 'download'}`)
      } catch (error) {
        this.$toast.error(error?.message || 'Could not cancel download')
      } finally {
        this.$delete(this.busy, item.id)
      }
    },
    async cancelAll() {
      const { value } = await Dialog.confirm({
        title: 'Cancel all downloads?',
        message: `Cancel and clear all ${this.downloadItems.length} queued download${this.downloadItems.length === 1 ? '' : 's'}?`,
        okButtonTitle: 'Cancel all',
        cancelButtonTitle: 'Keep'
      })
      if (!value) return
      await this.$hapticsImpact()
      this.busyAll = true
      try {
        await AbsDownloader.cancelAllDownloads()
        this.$store.commit('globals/clearItemDownloads')
        this.$toast.info('Cleared all downloads')
      } catch (error) {
        this.$toast.error(error?.message || 'Could not cancel downloads')
      } finally {
        this.busyAll = false
      }
    }
  },
  mounted() {
    this.refreshQueue()
  }
}
</script>
