<template>
  <div class="flex gap-3 px-4 py-3 border-b border-border" :class="{ 'opacity-50': greyed }">
    <div :class="opensBook ? 'cursor-pointer' : ''" @click="opensBook && open()">
      <librarian-cover :cover="book.cover" :title="book.title" />
    </div>
    <div class="flex-grow min-w-0">
      <div :class="opensBook ? 'cursor-pointer' : ''" @click="opensBook && open()">
        <p class="lib-serif font-semibold leading-snug lib-clamp2">{{ book.title || 'Untitled' }}</p>
        <p v-if="line" class="text-sm text-fg-muted truncate mt-0.5">{{ line }}</p>
      </div>

      <p class="text-sm mt-1.5 flex items-center gap-1.5" :class="statusClass">
        <span v-if="spinning" class="lib-spinner small" aria-hidden="true" />
        <span v-else class="material-symbols text-base leading-none">{{ icon }}</span>
        <span>{{ statusText }}</span>
      </p>
      <div v-if="request.state === 'downloading'" class="lib-bar" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100"><i :style="{ width: Math.max(2, progress) + '%' }" /></div>
      <p v-if="request.last_error && isOpen" class="text-xs text-fg-muted mt-1 break-words">Last problem: {{ request.last_error }}. Your server tries another download on its own.</p>
      <p v-if="meta" class="text-xs text-fg-muted mt-1">{{ meta }}</p>

      <div v-if="isOpen || opensBook" class="flex flex-wrap gap-2 mt-2">
        <button v-if="opensBook" type="button" class="lib-btn small primary" @click="open"><span class="material-symbols">headphones</span>Listen</button>
        <button v-if="canRetry" type="button" class="lib-btn small" :disabled="busy" @click="$emit('retry')"><span class="material-symbols">refresh</span>Retry</button>
        <button v-if="isOpen" type="button" class="lib-btn small danger" :disabled="busy" @click="$emit('cancel')">Cancel request</button>
      </div>
    </div>
  </div>
</template>

<script>
import { ACTIVE, OPEN, STATE_TEXT, ago, bookLine, percent } from '@/utils/librarian'

const ICON = { not_found: 'schedule', ready: 'check_circle', cancelled: 'block', missing: 'error' }

/** One request: how it's going, with Retry / Cancel while open and Listen once it's ready */
export default {
  props: {
    request: { type: Object, required: true },
    /** Everyone's requests (admins): say whose it is */
    showUser: Boolean,
    busy: Boolean
  },
  computed: {
    book() {
      return this.request.book || {}
    },
    line() {
      return bookLine(this.book)
    },
    isOpen() {
      return OPEN.includes(this.request.state)
    },
    opensBook() {
      return this.request.state === 'ready' && !!this.request.library_item_id
    },
    greyed() {
      return this.request.state === 'cancelled' || this.request.state === 'missing'
    },
    spinning() {
      return ACTIVE.includes(this.request.state) && this.request.state !== 'downloading'
    },
    canRetry() {
      return this.isOpen && (this.request.state === 'not_found' || !!this.request.last_error)
    },
    progress() {
      return percent(this.request.progress)
    },
    icon() {
      return ICON[this.request.state] || 'download'
    },
    statusText() {
      const r = this.request
      if (r.state === 'downloading') return `Downloading ${this.progress}%`
      if (r.state === 'not_found') return `Still looking${r.searched_at ? ` (last checked ${ago(r.searched_at)})` : ''}. Your server looks again every few hours.`
      if (r.state === 'ready') return `Ready to listen${r.closed ? ' · ' + ago(r.closed) : ''}`
      if (r.state === 'cancelled' || r.state === 'missing') return `${STATE_TEXT[r.state]}${r.closed ? ' · ' + ago(r.closed) : ''}`
      return STATE_TEXT[r.state] || r.state
    },
    statusClass() {
      const s = this.request.state
      if (s === 'ready') return 'text-success'
      if (s === 'not_found') return 'lib-text-want'
      if (ACTIVE.includes(s)) return 'lib-text-get'
      return 'text-fg-muted'
    },
    meta() {
      const r = this.request
      const parts = []
      if (r.origin === 'follow') {
        const f = this.$store.getters['librarian/follow'](r.follow_id)
        parts.push(f ? `From following ${f.scope === 'series' ? f.series : f.author}` : 'From a follow')
      }
      if (this.showUser && r.user?.username) parts.push(`For ${r.user.username}`)
      if (this.isOpen && r.created) parts.push(`Asked ${ago(r.created)}`)
      return parts.join(' · ')
    }
  },
  methods: {
    open() {
      this.$librarian.openBook(this.request.library_item_id)
    }
  }
}
</script>
