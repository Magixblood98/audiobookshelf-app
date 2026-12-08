<template>
  <librarian-page title="Following" tab="following" @retry="load">
    <template #actions>
      <button v-if="follows && follows.length > 1" type="button" class="lib-btn small pill mr-1" :disabled="checkingAll || loading" @click="checkAll">
        <span v-if="checkingAll" class="lib-spinner small" aria-hidden="true" />
        <span v-else class="material-symbols">sync</span>
        {{ checkingAll ? 'Checking…' : 'Check all' }}
      </button>
      <button type="button" class="abs-icon-btn" aria-label="Refresh following" :disabled="loading" @click="load">
        <span class="material-symbols text-xl" :class="loading ? 'animate-spin opacity-60' : ''">refresh</span>
      </button>
    </template>

    <!-- Skeleton loader -->
    <div v-if="!follows && loading" class="px-4 mt-4 space-y-2.5">
      <div v-for="n in 3" :key="n" class="abs-card p-3.5 flex gap-3">
        <div class="abs-skel w-10 h-10 rounded-xl flex-none" />
        <div class="flex-grow space-y-2 pt-0.5">
          <div class="abs-skel h-4 w-2/3" />
          <div class="abs-skel h-3 w-1/3" />
          <div class="abs-skel h-3 w-1/2" />
        </div>
      </div>
    </div>

    <div v-else-if="follows && !follows.length" class="px-4 pt-4">
      <div class="abs-card px-6 py-8 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3" style="background: var(--lib-want-soft)">
          <span class="material-symbols text-3xl lib-text-want" aria-hidden="true">bookmarks</span>
        </div>
        <h2 class="lib-serif text-xl font-semibold">Not following anything yet</h2>
        <p class="text-sm text-fg-muted mt-2 leading-relaxed">Open any book in your library and tap <b>Follow series</b> to auto-request missing and upcoming books, or <b>Follow author</b> for new releases.</p>
      </div>
    </div>

    <template v-else-if="follows">
      <div v-if="seriesCount && authorCount" class="abs-chips px-4 pt-3">
        <button type="button" class="abs-pill" :class="{ on: scopeFilter === 'all' }" @click="scopeFilter = 'all'">
          All <span class="opacity-65 text-xs">{{ follows.length }}</span>
        </button>
        <button type="button" class="abs-pill" :class="{ on: scopeFilter === 'series' }" @click="scopeFilter = 'series'">
          Series <span class="opacity-65 text-xs">{{ seriesCount }}</span>
        </button>
        <button type="button" class="abs-pill" :class="{ on: scopeFilter === 'author' }" @click="scopeFilter = 'author'">
          Authors <span class="opacity-65 text-xs">{{ authorCount }}</span>
        </button>
      </div>

      <div class="px-4 mt-3 space-y-2.5">
        <div v-for="f in visibleFollows" :key="f.id" class="abs-card p-3.5 flex gap-3">
          <div
            class="w-10 h-10 rounded-xl flex-none flex items-center justify-center mt-0.5"
            :style="{ background: f.scope === 'series' ? 'var(--lib-want-soft)' : 'var(--lib-get-soft)' }"
            aria-hidden="true"
          >
            <span class="material-symbols text-xl" :class="f.scope === 'series' ? 'lib-text-want' : 'lib-text-get'">
              {{ f.scope === 'series' ? 'collections_bookmark' : 'person' }}
            </span>
          </div>
          <div class="flex-grow min-w-0">
            <p class="lib-serif font-semibold text-[15px] leading-snug">{{ name(f) }}</p>
            <p class="text-xs text-fg-muted mt-0.5">{{ kind(f) }}</p>
            <p class="text-xs text-fg-muted mt-1.5 break-words">{{ checked(f) }}</p>
            <div class="flex flex-wrap gap-2 mt-2.5">
              <button type="button" class="lib-btn small pill" :disabled="!!busy[f.id]" @click="check(f)">
                <span v-if="busy[f.id] === 'check'" class="lib-spinner small" aria-hidden="true" />
                <span v-else class="material-symbols">refresh</span>Check now
              </button>
              <button type="button" class="lib-btn small danger pill" :disabled="!!busy[f.id]" @click="unfollow(f)">Unfollow</button>
            </div>
          </div>
        </div>
      </div>

      <p class="px-4 pt-4 text-xs text-fg-muted text-center">To follow more, open any book in your library and tap Follow series or Follow author.</p>
    </template>
  </librarian-page>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { ago, toMs } from '@/utils/librarian'

/** The series and authors I follow */
export default {
  data() {
    return { loading: false, checkingAll: false, busy: {}, scopeFilter: 'all' }
  },
  computed: {
    follows() {
      return this.$store.state.librarian.follows
    },
    seriesCount() {
      return (this.follows || []).filter((f) => f.scope === 'series').length
    },
    authorCount() {
      return (this.follows || []).filter((f) => f.scope === 'author').length
    },
    visibleFollows() {
      const list = this.follows || []
      if (this.scopeFilter === 'all') return list
      return list.filter((f) => f.scope === this.scopeFilter)
    }
  },
  methods: {
    name(f) {
      return (f.scope === 'series' ? f.series : f.author) || 'Unknown'
    },
    kind(f) {
      if (f.scope === 'series') return f.author ? `Series · ${f.author}` : 'Series · missing & new releases'
      return 'Author · new releases'
    },
    checked(f) {
      if (!f.last_check) return Date.now() - toMs(f.created) < 5 * 60000 ? 'First check in a minute or two' : 'Not checked yet'
      return `Checked ${ago(f.last_check)}${f.last_result ? ' · ' + f.last_result : ''}`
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
    async checkAll() {
      if (this.checkingAll || !this.follows?.length) return
      await this.$hapticsImpact()
      this.checkingAll = true
      let ok = 0
      try {
        for (const f of this.follows) {
          try {
            await this.$librarian.checkFollow(f.id)
            ok++
          } catch {}
        }
        if (ok) {
          this.$toast.info(`Checking ${ok} followed item${ok === 1 ? '' : 's'}. Anything new shows up in Requests.`)
          setTimeout(() => this.$librarian.loadFollows().catch(() => {}), 8000)
        }
      } finally {
        this.checkingAll = false
      }
    },
    async check(f) {
      await this.$hapticsImpact()
      this.$set(this.busy, f.id, 'check')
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
      this.$set(this.busy, f.id, 'unfollow')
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
