<template>
  <librarian-page title="Following" tab="following" @retry="load">
    <p class="px-4 pt-4 text-sm text-fg-muted">Following a series gets every released book in it that you don’t have, then new ones as they come out. Following an author gets their new releases. To follow, open a book in your library and tap Follow.</p>

    <p v-if="!follows && loading" class="py-8 text-center text-fg-muted">Loading…</p>
    <div v-else-if="follows && !follows.length" class="px-8 py-10 text-center">
      <span class="material-symbols text-5xl lib-text-want" aria-hidden="true">bookmarks</span>
      <h2 class="lib-serif text-xl font-semibold mt-2">Not following anything yet</h2>
      <p class="text-fg-muted mt-2">Open a book in your library and tap Follow series or Follow author.</p>
    </div>
    <div v-else-if="follows" class="border-t border-border mt-4">
      <div v-for="f in follows" :key="f.id" class="flex gap-3 px-4 py-3 border-b border-border">
        <span class="material-symbols text-2xl lib-text-want flex-none mt-0.5" aria-hidden="true">{{ f.scope === 'series' ? 'collections_bookmark' : 'person' }}</span>
        <div class="flex-grow min-w-0">
          <p class="lib-serif font-semibold">{{ name(f) }}</p>
          <p class="text-sm text-fg-muted">{{ kind(f) }}</p>
          <p class="text-xs text-fg-muted mt-1 break-words">{{ checked(f) }}</p>
          <div class="flex flex-wrap gap-2 mt-2">
            <button type="button" class="lib-btn small" :disabled="!!busy[f.id]" @click="check(f)"><span class="material-symbols">refresh</span>Check now</button>
            <button type="button" class="lib-btn small danger" :disabled="!!busy[f.id]" @click="unfollow(f)">Unfollow</button>
          </div>
        </div>
      </div>
    </div>
  </librarian-page>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { ago, toMs } from '@/utils/librarian'

/** The series and authors I follow */
export default {
  data() {
    return { loading: false, busy: {} }
  },
  computed: {
    follows() {
      return this.$store.state.librarian.follows
    }
  },
  methods: {
    name(f) {
      return (f.scope === 'series' ? f.series : f.author) || 'Unknown'
    },
    kind(f) {
      if (f.scope === 'series') return f.author ? `Series by ${f.author}` : 'Series'
      return 'Author · new releases'
    },
    checked(f) {
      if (!f.last_check) return Date.now() - toMs(f.created) < 5 * 60000 ? 'First check in a minute or two' : 'Not checked yet'
      return `Checked ${ago(f.last_check)}${f.last_result ? ': ' + f.last_result : ''}`
    },
    async load() {
      if (!this.$librarian.signedIn) return
      this.loading = true
      try {
        await this.$librarian.loadFollows()
      } catch (error) {
        if (!error.offline) this.$toast.error(error.message)
      } finally {
        this.loading = false
      }
    },
    async check(f) {
      this.$set(this.busy, f.id, true)
      try {
        await this.$librarian.checkFollow(f.id)
        this.$toast.info(`Checking ${this.name(f)} now. Anything new shows up in Requests.`)
        setTimeout(() => this.$librarian.loadFollows().catch(() => {}), 8000)
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.$delete(this.busy, f.id)
      }
    },
    async unfollow(f) {
      const { value } = await Dialog.confirm({
        title: `Stop following ${this.name(f)}?`,
        message: 'Books already requested carry on. New ones won’t be requested.',
        okButtonTitle: 'Unfollow',
        cancelButtonTitle: 'Keep following'
      })
      if (!value) return
      this.$set(this.busy, f.id, true)
      try {
        await this.$librarian.unfollow(f.id)
        this.$toast.info(`Stopped following ${this.name(f)}`)
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.$delete(this.busy, f.id)
      }
    }
  },
  mounted() {
    this.load()
  }
}
</script>
