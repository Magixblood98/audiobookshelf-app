<template>
  <nuxt-link v-if="active" to="/librarian/requests" class="relative mx-1.5 flex items-center h-10" :aria-label="`Librarian: ${active} audiobook${active === 1 ? '' : 's'} on the way`">
    <span class="material-symbols text-2xl leading-none lib-text-get">local_library</span>
    <span class="absolute top-0.5 -right-1.5 min-w-4 h-4 px-1 rounded-full text-xxs leading-4 text-center font-semibold lib-badge">{{ active }}</span>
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
