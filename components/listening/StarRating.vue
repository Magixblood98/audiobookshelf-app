<template>
  <div class="inline-flex items-center justify-center gap-0.5 px-2.5 py-1 rounded-full" style="background: var(--abs-surface); border: 1px solid var(--abs-surface-border)" role="radiogroup" aria-label="Your rating">
    <button
      v-for="n in 5"
      :key="n"
      type="button"
      role="radio"
      :aria-checked="String(n === rating)"
      :aria-label="`${n} star${n === 1 ? '' : 's'}`"
      class="material-symbols text-xl leading-none p-0.5 transition-transform active:scale-125"
      :class="n <= rating ? 'fill lib-text-want' : 'text-fg-muted opacity-40'"
      @click="rate(n)"
    >
      star
    </button>
    <span v-if="rating" class="text-xs font-semibold lib-text-want pl-1 pr-0.5 tabular-nums">{{ rating }}/5</span>
  </div>
</template>

<script>
/** Your own 1–5 star rating for a book, kept on this phone. Tap the current rating again to clear it. */
export default {
  props: {
    libraryItemId: String
  },
  computed: {
    rating() {
      return this.$store.state.listening.ratings[this.libraryItemId] || 0
    }
  },
  methods: {
    async rate(n) {
      await this.$hapticsImpact()
      this.$listening.setRating(this.libraryItemId, n === this.rating ? 0 : n)
    }
  }
}
</script>
