<template>
  <div class="abs-card p-3.5" :class="{ 'opacity-55': greyed }">
    <div class="flex gap-3">
      <div class="flex-none" :class="opensBook ? 'cursor-pointer' : ''" @click="opensBook && open()">
        <librarian-cover :cover="book.cover" :title="book.title" />
      </div>
      <div class="flex-grow min-w-0">
        <div :class="opensBook ? 'cursor-pointer' : ''" @click="opensBook && open()">
          <p class="lib-serif font-semibold leading-snug lib-clamp2 text-[15px]">{{ book.title || 'Untitled' }}</p>
          <p v-if="line" class="text-xs text-fg-muted truncate mt-0.5">{{ line }}</p>
        </div>

        <p class="text-xs font-medium mt-2 flex items-center gap-1.5" :class="statusClass">
          <span v-if="spinning" class="lib-spinner small" aria-hidden="true" />
          <span v-else class="material-symbols text-base leading-none" :class="{ fill: request.state === 'ready' }">{{ icon }}</span>
          <span class="leading-snug">{{ statusText }}</span>
        </p>

        <div v-if="request.state === 'downloading'" class="lib-bar" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
          <i :style="{ width: Math.max(3, progress) + '%' }" />
        </div>
        <div v-else-if="spinning" class="lib-bar indeterminate" aria-hidden="true"><i /></div>

        <p v-if="request.last_error && isOpen" class="text-xs text-fg-muted mt-1.5 break-words">
          Last problem: {{ request.last_error }}. Server will try another download automatically.
        </p>
        <p v-if="meta" class="text-xxs text-fg-muted mt-1.5">{{ meta }}</p>

        <div v-if="isOpen || opensBook" class="flex flex-wrap gap-2 mt-2.5">
          <button v-if="opensBook" type="button" class="lib-btn small primary pill" @click="open">
            <span class="material-symbols">headphones</span>Listen
          </button>
          <button v-if="canRetry" type="button" class="lib-btn small pill" :disabled="busy" @click="$emit('retry')">
            <span v-if="busy" class="lib-spinner small" aria-hidden="true" />
            <span v-else class="material-symbols">refresh</span>Retry
          </button>
          <button v-if="isOpen" type="button" class="lib-btn small danger pill" :disabled="busy" @click="$emit('cancel')">Cancel</button>
        </div>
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
      if (r.state === 'downloading') return `Downloading · ${this.progress}%`
      if (r.state === 'not_found') return `Still looking${r.searched_at ? ` · checked ${ago(r.searched_at)}` : ''}`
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
      if (this.isOpen && r.created) parts.push(`Requested ${ago(r.created)}`)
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
