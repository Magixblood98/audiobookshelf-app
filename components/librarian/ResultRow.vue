<template>
  <div class="abs-card abs-card-interactive flex items-center gap-3 p-3" :class="{ 'opacity-60': greyed }">
    <div class="cursor-pointer flex-none" @click="$emit('inspect', result)">
      <librarian-cover :cover="result.cover" :title="result.title" />
    </div>
    <div class="flex-grow min-w-0 cursor-pointer" @click="$emit('inspect', result)">
      <p class="lib-serif font-semibold leading-snug lib-clamp2 text-[15px]">{{ result.title }}</p>
      <p v-if="result.subtitle" class="text-xs text-fg-muted truncate mt-0.5">{{ result.subtitle }}</p>
      <p v-if="line" class="text-xs text-fg-muted truncate mt-1">{{ line }}</p>
      <p v-if="note" class="text-xs mt-1" :class="noteClass">{{ note }}</p>
      <div v-if="state === 'downloading'" class="lib-bar" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
        <i :style="{ width: Math.max(2, progress) + '%' }" />
      </div>
    </div>
    <div class="flex-none">
      <button v-if="canGet" type="button" class="lib-btn small primary pill" :disabled="busy" :aria-label="`Get ${result.title}`" @click.stop="$emit('get')">
        <span v-if="busy" class="lib-spinner small" aria-hidden="true" />
        <span v-else class="material-symbols text-base leading-none">download</span>
        {{ busy ? 'Getting' : 'Get' }}
      </button>
      <button v-else-if="state === 'ready'" type="button" class="lib-btn small primary pill" @click.stop="open">
        <span class="material-symbols text-base leading-none">headphones</span>Listen
      </button>
      <button v-else-if="state === 'owned'" type="button" class="abs-pill success" :disabled="!libraryItemId" @click.stop="open">
        <span class="material-symbols text-base leading-none fill">check_circle</span>Owned
      </button>
      <nuxt-link v-else to="/librarian/requests" class="lib-chip" :class="state === 'not_found' ? 'want' : 'get'" @click.native.stop>
        <span v-if="spinning" class="lib-spinner small" aria-hidden="true" />
        {{ chipText }}
      </nuxt-link>
    </div>
  </div>
</template>

<script>
import { ACTIVE, CHIP_TEXT, DONE, GETTABLE, bookLine, percent } from '@/utils/librarian'

/** One search result with a button that follows its state: Get, Requested (and how it's going), In library, Listen */
export default {
  props: {
    result: { type: Object, required: true },
    busy: Boolean
  },
  computed: {
    /** The request behind this result as last loaded: it moves on after "Get" */
    live() {
      return this.$store.getters['librarian/request'](this.result.request_id)
    },
    state() {
      return this.live?.state || this.result.state
    },
    libraryItemId() {
      return this.live?.library_item_id || this.result.library_item_id
    },
    progress() {
      return percent(this.live ? this.live.progress : this.result.progress)
    },
    canGet() {
      return GETTABLE.includes(this.state)
    },
    greyed() {
      return this.state === 'cancelled' || this.state === 'missing'
    },
    spinning() {
      return ACTIVE.includes(this.state) && this.state !== 'downloading'
    },
    chipText() {
      return this.state === 'downloading' ? `${this.progress}%` : CHIP_TEXT[this.state] || 'Requested'
    },
    line() {
      return bookLine(this.result)
    },
    note() {
      if (this.state === 'requested_by_someone') return 'Someone else asked for this. Get it too to hear when it’s ready.'
      if (this.state === 'not_found') return 'Not found yet · server checks again every few hours'
      if (this.state === 'cancelled') return 'Cancelled'
      if (this.state === 'missing') return 'Missing'
      if (this.live?.last_error && !DONE.includes(this.state)) return 'A download failed; server is trying another.'
      return ''
    },
    noteClass() {
      return this.state === 'not_found' || this.live?.last_error ? 'lib-text-want' : 'text-fg-muted'
    }
  },
  methods: {
    open() {
      this.$librarian.openBook(this.libraryItemId)
    }
  }
}
</script>
