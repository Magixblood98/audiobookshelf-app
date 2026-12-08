<template>
  <div v-if="downloadItems.length" class="cursor-pointer" @click="clickedIt">
    <widgets-circle-progress :value="progress" :count="downloadItemPartsRemaining.length || downloadItems.length" />
  </div>
</template>

<script>
import { AbsDownloader } from '@/plugins/capacitor'

function computeItemProgress(downloadItem) {
  const parts = downloadItem.downloadItemParts || []
  let totalBytes = 0
  let totalBytesDownloaded = 0
  parts.forEach((dip) => {
    totalBytes += dip.completed ? Number(dip.bytesDownloaded || 0) : Number(dip.fileSize || 0)
    totalBytesDownloaded += Number(dip.bytesDownloaded || 0)
  })
  return totalBytes > 0 ? Math.min(1, totalBytesDownloaded / totalBytes) : 0
}

export default {
  data() {
    return {
      downloadItemListener: null,
      completeListener: null,
      removedListener: null,
      itemPartUpdateListener: null,
      queueChangedListener: null
    }
  },
  computed: {
    downloadItems() {
      return this.$store.state.globals.itemDownloads
    },
    downloadItemParts() {
      let parts = []
      this.downloadItems.forEach((di) => parts.push(...(di.downloadItemParts || [])))
      return parts
    },
    downloadItemPartsRemaining() {
      return this.downloadItemParts.filter((dip) => !dip.completed)
    },
    progress() {
      let totalBytes = 0
      let totalBytesDownloaded = 0
      this.downloadItemParts.forEach((dip) => {
        totalBytes += dip.fileSize || 0
        totalBytesDownloaded += dip.bytesDownloaded || 0
      })

      if (!totalBytes) return 0
      return Math.min(1, totalBytesDownloaded / totalBytes)
    },
    isIos() {
      return this.$platform === 'ios'
    }
  },
  methods: {
    clickedIt() {
      this.$router.push('/downloading')
    },
    hydrateDownloadItem(downloadItem) {
      downloadItem.itemProgress = computeItemProgress(downloadItem)
      downloadItem.episodes = (downloadItem.downloadItemParts || []).filter((dip) => dip.episode).map((dip) => dip.episode)
      this.$store.commit('globals/addUpdateItemDownload', downloadItem)
    },
    async syncFromNative() {
      if (this.isIos || !AbsDownloader.getDownloadItems) return
      try {
        const res = await AbsDownloader.getDownloadItems()
        const items = res?.items || []
        this.$store.commit('globals/clearItemDownloads')
        items.forEach((di) => this.hydrateDownloadItem(di))
      } catch (error) {
        console.error('Failed to sync download items from native', error)
      }
    },
    onItemDownloadComplete(data) {
      console.log('DownloadProgressIndicator onItemDownloadComplete', JSON.stringify(data))
      if (!data || !data.libraryItemId) {
        console.error('Invalid item download complete payload')
        return
      }

      if (!data.localLibraryItem) {
        this.$toast.error(this.$strings.MessageItemDownloadCompleteFailedToCreate)
      } else {
        this.$eventBus.$emit('new-local-library-item', data.localLibraryItem)
      }

      if (data.localMediaProgress) {
        console.log('onItemDownloadComplete updating local media progress', data.localMediaProgress.id)
        this.$store.commit('globals/updateLocalMediaProgress', data.localMediaProgress)
      }

      this.$store.commit('globals/removeItemDownload', data.libraryItemId)
    },
    onDownloadItem(downloadItem) {
      console.log('DownloadProgressIndicator onDownloadItem', JSON.stringify(downloadItem))
      this.hydrateDownloadItem(downloadItem)
    },
    onDownloadItemRemoved(data) {
      if (data?.downloadItemId) {
        this.$store.commit('globals/removeItemDownload', data.downloadItemId)
      }
    },
    onDownloadItemPartUpdate(itemPart) {
      this.$store.commit('globals/updateDownloadItemPart', itemPart)
    },
    onQueueChanged(data) {
      if (!data?.hasWork) {
        // Re-sync with native queue so failed/waiting items remain visible for Retry or Cancel
        this.syncFromNative()
      }
    }
  },
  async mounted() {
    this.downloadItemListener = await AbsDownloader.addListener('onDownloadItem', (data) => this.onDownloadItem(data))
    this.itemPartUpdateListener = await AbsDownloader.addListener('onDownloadItemPartUpdate', (data) => this.onDownloadItemPartUpdate(data))
    this.queueChangedListener = await AbsDownloader.addListener('onQueueChanged', (data) => this.onQueueChanged(data))
    this.completeListener = await AbsDownloader.addListener('onItemDownloadComplete', (data) => this.onItemDownloadComplete(data))
    this.removedListener = await AbsDownloader.addListener('onDownloadItemRemoved', (data) => this.onDownloadItemRemoved(data))
    this.syncFromNative()
  },
  beforeDestroy() {
    this.downloadItemListener?.remove()
    this.completeListener?.remove()
    this.removedListener?.remove()
    this.itemPartUpdateListener?.remove()
    this.queueChangedListener?.remove()
  }
}
</script>
