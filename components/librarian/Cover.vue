<template>
  <div class="lib-cover" :class="size" :style="{ background: cloth }" aria-hidden="true">
    <span>{{ letters }}</span>
    <img v-if="src && !failed" :src="src" alt="" loading="lazy" decoding="async" @error="failed = true" />
  </div>
</template>

<script>
import { CLOTH, hashStr, initials } from '@/utils/librarian'

/** A book cover from the Librarian, with a cloth-colored placeholder while it loads or when there isn't one */
export default {
  props: {
    cover: String,
    title: String,
    size: { type: String, default: '' }
  },
  data() {
    return { failed: false }
  },
  watch: {
    src() {
      this.failed = false
    }
  },
  computed: {
    src() {
      return this.$librarian.coverUrl(this.cover)
    },
    cloth() {
      return CLOTH[hashStr(this.title) % CLOTH.length]
    },
    letters() {
      return initials(this.title)
    }
  }
}
</script>
