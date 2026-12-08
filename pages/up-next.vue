<template>
  <div class="w-full h-full flex flex-col bg-bg">
    <!-- Sticky Header -->
    <div class="flex-none bg-bg border-b border-border/70 px-4 pt-3 pb-2.5 flex items-center gap-2">
      <h1 class="lib-serif text-xl font-semibold flex-grow">Up next</h1>
      <span v-if="queue.length" class="abs-pill on">{{ queue.length }} queued</span>
      <button v-if="queue.length" type="button" class="lib-btn small danger pill" @click="clear">Clear</button>
    </div>

    <div class="flex-grow overflow-y-auto px-4 py-4 pb-10">
      <!-- Currently Playing card -->
      <div v-if="nowPlaying" class="mb-5">
        <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted mb-2 flex items-center gap-2">
          <span class="abs-live-dot" :style="{ backgroundColor: playerIsPlaying ? '#4CAF50' : 'var(--lib-want)' }" />
          {{ playerIsPlaying ? 'Now playing' : 'Paused' }}
        </p>
        <div class="abs-card abs-card-interactive p-3 flex items-center gap-3 cursor-pointer" @click="openNowPlaying">
          <librarian-cover :cover="nowPlayingCover" :title="nowPlaying.displayTitle" size="sq" />
          <div class="flex-grow min-w-0">
            <p class="lib-serif font-semibold text-sm truncate">{{ nowPlaying.displayTitle || 'Untitled' }}</p>
            <p v-if="nowPlaying.displayAuthor" class="text-xs text-fg-muted truncate mt-0.5">{{ nowPlaying.displayAuthor }}</p>
          </div>
          <span class="material-symbols text-xl lib-text-want flex-none">{{ playerIsPlaying ? 'graphic_eq' : 'pause_circle' }}</span>
        </div>
      </div>

      <!-- Queue section -->
      <div v-if="!queue.length" class="abs-card px-6 py-8 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3" style="background: var(--lib-want-soft)">
          <span class="material-symbols text-3xl lib-text-want" aria-hidden="true">queue_music</span>
        </div>
        <h2 class="lib-serif text-lg font-semibold">Nothing queued yet</h2>
        <p class="text-sm text-fg-muted mt-1.5 leading-relaxed">
          Tap <b>Add to Up Next</b> on any book’s page or its ⋮ menu to line up your next reads.
        </p>
        <p v-if="settings.continueSeries" class="text-xs lib-text-want mt-3 font-medium">
          Auto-continue is on: the next book in the current series plays automatically.
        </p>
      </div>

      <template v-else>
        <div class="flex items-center justify-between mb-2">
          <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Playing next</p>
          <p class="text-xxs text-fg-muted">Drag handle to reorder</p>
        </div>

        <draggable v-model="queueModel" handle=".drag-handle" :animation="180" ghost-class="abs-drag-ghost" chosen-class="abs-drag-chosen" class="space-y-2">
          <div v-for="(e, i) in queueModel" :key="e.id" class="abs-card p-2.5 flex items-center gap-2.5">
            <div class="drag-handle flex-none flex flex-col items-center justify-center px-1 py-2 text-fg-muted cursor-grab active:cursor-grabbing" aria-label="Drag to reorder">
              <span class="material-symbols text-lg leading-none opacity-60">drag_indicator</span>
              <span class="text-xxs font-semibold tabular-nums mt-0.5 opacity-75">{{ i + 1 }}</span>
            </div>
            <div class="flex-none cursor-pointer" @click="open(e)">
              <librarian-cover :cover="coverOf(e)" :title="e.title" size="sq" />
            </div>
            <div class="flex-grow min-w-0 cursor-pointer" @click="open(e)">
              <p class="lib-serif text-sm font-semibold truncate leading-snug">{{ e.title }}</p>
              <p v-if="e.author" class="text-xs text-fg-muted truncate mt-0.5">{{ e.author }}</p>
            </div>
            <button type="button" class="abs-icon-btn flex-none lib-text-want" :aria-label="'Play ' + e.title" @click="playNow(e)">
              <span class="material-symbols text-2xl fill">play_arrow</span>
            </button>
            <button type="button" class="abs-icon-btn flex-none" aria-label="Remove from queue" @click="remove(e)">
              <span class="material-symbols text-lg">close</span>
            </button>
          </div>
        </draggable>
      </template>

      <!-- Automation settings card -->
      <h2 class="lib-section px-0 mt-5">Playback automation</h2>
      <div class="abs-card overflow-hidden divide-y divide-border/60">
        <label class="flex items-center gap-3 px-4 py-3.5 cursor-pointer">
          <span class="flex-grow">
            <span class="block text-sm font-medium">Auto-continue series</span>
            <span class="block text-xs text-fg-muted">Play the next unfinished book in the series if Up Next is empty</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="settings.continueSeries" @change="toggle('continueSeries')" />
        </label>
        <label class="flex items-center gap-3 px-4 py-3.5 cursor-pointer">
          <span class="flex-grow">
            <span class="block text-sm font-medium">Per-book playback speed</span>
            <span class="block text-xs text-fg-muted">Automatically restore the last speed used for each book</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="settings.perBookSpeed" @change="toggle('perBookSpeed')" />
        </label>
        <label class="flex items-center gap-3 px-4 py-3.5 cursor-pointer">
          <span class="flex-grow">
            <span class="block text-sm font-medium">Auto-clean finished downloads</span>
            <span class="block text-xs text-fg-muted">Remove a downloaded book from this phone after finishing it</span>
          </span>
          <input type="checkbox" class="lib-switch" :checked="settings.deleteFinished" @change="toggle('deleteFinished')" />
        </label>
      </div>
    </div>
  </div>
</template>

<script>
import draggable from 'vuedraggable'
import { Dialog } from '@capacitor/dialog'

export default {
  components: { draggable },
  computed: {
    queue() {
      return this.$store.state.listening.queue
    },
    queueModel: {
      get() {
        return this.queue
      },
      set(next) {
        this.$listening.setQueue(next)
      }
    },
    settings() {
      return this.$store.state.listening.settings
    },
    nowPlaying() {
      const s = this.$store.state.currentPlaybackSession
      return s && s.mediaType === 'book' ? s : null
    },
    playerIsPlaying() {
      return !!this.$store.state.playerIsPlaying
    },
    nowPlayingCover() {
      const id = this.nowPlaying?.libraryItemId
      if (!id || String(id).startsWith('local')) return null
      return this.$store.getters['globals/getLibraryItemCoverSrcById'](id)
    }
  },
  methods: {
    coverOf(e) {
      if (!e.id || String(e.id).startsWith('local')) return null
      return this.$store.getters['globals/getLibraryItemCoverSrcById'](e.id)
    },
    open(e) {
      this.$router.push(`/item/${e.localId || e.id}`)
    },
    openNowPlaying() {
      if (!this.nowPlaying) return
      const id = this.nowPlaying.localLibraryItem?.id || this.nowPlaying.libraryItemId
      if (id) this.$router.push(`/item/${id}`)
    },
    async playNow(e) {
      await this.$hapticsImpact()
      await this.$listening.removeFromQueue(e.id)
      await this.$listening.playEntry(e)
    },
    async remove(e) {
      await this.$hapticsImpact()
      await this.$listening.removeFromQueue(e.id)
    },
    async clear() {
      const { value } = await Dialog.confirm({
        title: 'Clear Up Next?',
        message: `Remove all ${this.queue.length} book${this.queue.length === 1 ? '' : 's'} from your Up Next queue?`,
        okButtonTitle: 'Clear queue',
        cancelButtonTitle: 'Keep'
      })
      if (!value) return
      await this.$hapticsImpact()
      await this.$listening.clearQueue()
    },
    async toggle(key) {
      await this.$hapticsImpact()
      this.$listening.updateSettings({ [key]: !this.settings[key] })
    }
  }
}
</script>
