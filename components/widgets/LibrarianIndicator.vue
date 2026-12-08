<template>
  <nuxt-link
    v-if="active"
    to="/librarian/requests"
    class="relative mx-1 h-8 px-2 rounded-full flex items-center gap-1 border transition-transform active:scale-95"
    style="border-color: var(--lib-get-border); background: var(--lib-get-soft); color: var(--lib-get)"
    :aria-label="`Librarian: ${active} audiobook${active === 1 ? '' : 's'} on the way`"
  >
    <span class="material-symbols text-lg leading-none">local_library</span>
    <span class="text-xs font-semibold leading-none">{{ active }}</span>
  </nuxt-link>
</template>

<script>
/** In the app bar while Librarian requests are moving (searching, downloading, being added). Kept fresh by librarian/Watcher. */
export default {
  computed: {
    active() {
      return this.$store.getters['librarian/activeCount']
    }
  }
}
</script>
