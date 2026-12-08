<template>
  <librarian-page title="Requests" tab="requests" :poll="hasActive" @poll="refresh" @retry="load">
    <template #actions>
      <button type="button" class="abs-icon-btn" aria-label="Refresh requests" :disabled="loading" @click="load">
        <span class="material-symbols text-xl" :class="loading ? 'animate-spin opacity-60' : ''">refresh</span>
      </button>
    </template>

    <div v-if="isAdmin" class="px-4 pt-3">
      <librarian-seg :options="[['mine', 'Mine'], ['everyone', 'Everyone’s']]" :value="who" @input="setWho" />
    </div>

    <!-- Skeleton loader -->
    <div v-if="!openList && loading" class="px-4 mt-4 space-y-2.5">
      <div v-for="n in 3" :key="n" class="abs-card p-3.5 flex gap-3">
        <div class="abs-skel flex-none" style="width: 46px; height: 68px" />
        <div class="flex-grow space-y-2 pt-1">
          <div class="abs-skel h-4 w-3/4" />
          <div class="abs-skel h-3 w-1/2" />
          <div class="abs-skel h-3 w-2/5" />
        </div>
      </div>
    </div>

    <template v-else-if="openList">
      <!-- Filter chips -->
      <div v-if="openList.length || (doneList && doneList.length)" class="abs-chips px-4 pt-3">
        <button v-for="f in filterOptions" :key="f.id" type="button" class="abs-pill" :class="{ on: filter === f.id }" @click="filter = f.id">
          <span>{{ f.label }}</span>
          <span class="opacity-65 text-xs">{{ f.count }}</span>
        </button>
      </div>

      <!-- In progress -->
      <template v-if="showOpenSection">
        <h2 class="lib-section">In progress<span v-if="visibleOpen.length"> · {{ visibleOpen.length }}</span></h2>
        <div v-if="visibleOpen.length" class="px-4 space-y-2.5">
          <librarian-request-row
            v-for="r in visibleOpen"
            :key="r.id"
            :request="r"
            :show-user="who === 'everyone'"
            :busy="!!busy[r.id]"
            @retry="retry(r)"
            @cancel="cancel(r)"
          />
        </div>
        <div v-else class="mx-4 abs-card p-6 text-center">
          <span class="material-symbols text-4xl text-fg-muted opacity-60" aria-hidden="true">inbox</span>
          <p class="text-sm text-fg-muted mt-2">
            {{ filter === 'all' ? 'Nothing on the way right now.' : 'No requests match this filter.' }}
          </p>
          <nuxt-link v-if="filter === 'all'" to="/librarian" replace class="lib-btn small primary pill mt-3">
            <span class="material-symbols">search</span>Find an audiobook
          </nuxt-link>
        </div>
      </template>

      <!-- Finished -->
      <template v-if="showDoneSection && doneList && doneList.length">
        <div class="flex items-center justify-between pr-4 mt-3">
          <h2 class="lib-section">Finished · {{ visibleDone.length }}</h2>
          <button v-if="cancelledCount" type="button" class="text-xs text-fg-muted mt-2.5 px-2 py-1 rounded-full" style="background: var(--abs-surface)" @click="hideCancelled = !hideCancelled">
            {{ hideCancelled ? `Show ${cancelledCount} cancelled` : 'Hide cancelled' }}
          </button>
        </div>
        <div v-if="visibleDone.length" class="px-4 space-y-2.5">
          <librarian-request-row v-for="r in visibleDone" :key="r.id" :request="r" :show-user="who === 'everyone'" />
        </div>
        <p v-else class="px-4 text-sm text-fg-muted">No finished requests in this view.</p>
      </template>
    </template>
  </librarian-page>
</template>

<script>
import { Dialog } from '@capacitor/dialog'
import { ACTIVE } from '@/utils/librarian'

/** My requests: what's on the way (refreshed every 10 s while something is moving) and what finished */
export default {
  data() {
    return { who: 'mine', everyone: null, loading: false, busy: {}, filter: 'all', hideCancelled: false }
  },
  computed: {
    isAdmin() {
      return this.$store.getters['librarian/isAdmin']
    },
    openList() {
      return this.who === 'everyone' ? this.everyone?.open || null : this.$store.state.librarian.open
    },
    doneList() {
      return this.who === 'everyone' ? this.everyone?.done || null : this.$store.state.librarian.done
    },
    hasActive() {
      return (this.openList || []).some((r) => ACTIVE.includes(r.state))
    },
    activeCount() {
      return (this.openList || []).filter((r) => ACTIVE.includes(r.state)).length
    },
    waitingCount() {
      return (this.openList || []).filter((r) => r.state === 'not_found').length
    },
    readyCount() {
      return (this.doneList || []).filter((r) => r.state === 'ready').length
    },
    cancelledCount() {
      return (this.doneList || []).filter((r) => r.state === 'cancelled' || r.state === 'missing').length
    },
    filterOptions() {
      const total = (this.openList || []).length + (this.doneList || []).length
      return [
        { id: 'all', label: 'All', count: total },
        { id: 'active', label: 'Active', count: this.activeCount },
        { id: 'waiting', label: 'Still looking', count: this.waitingCount },
        { id: 'ready', label: 'Ready', count: this.readyCount }
      ].filter((f) => f.id === 'all' || f.count > 0)
    },
    showOpenSection() {
      return this.filter !== 'ready'
    },
    showDoneSection() {
      return this.filter === 'all' || this.filter === 'ready'
    },
    visibleOpen() {
      const list = this.openList || []
      if (this.filter === 'active') return list.filter((r) => ACTIVE.includes(r.state))
      if (this.filter === 'waiting') return list.filter((r) => r.state === 'not_found')
      return list
    },
    visibleDone() {
      const list = this.doneList || []
      if (this.filter === 'ready') return list.filter((r) => r.state === 'ready')
      if (this.hideCancelled) return list.filter((r) => r.state !== 'cancelled' && r.state !== 'missing')
      return list
    }
  },
  methods: {
    async load() {
      if (!this.$librarian.signedIn) return
      this.loading = true
      if (!this.$store.state.librarian.me) this.$librarian.loadMe().catch(() => {})
      if (!this.$store.state.librarian.follows) this.$librarian.loadFollows().catch(() => {})
      try {
        if (this.who === 'everyone') this.everyone = await this.$librarian.loadEveryone()
        else await Promise.all([this.$librarian.refreshOpen(), this.$librarian.loadDone()])
      } catch (error) {
        if (!error.offline) this.$toast.error(error.message)
      } finally {
        this.loading = false
      }
    },
    /** Quiet: the banner says so if the server can't be reached */
    async refresh() {
      if (!this.$librarian.signedIn) return
      try {
        if (this.who === 'everyone') this.everyone = await this.$librarian.loadEveryone()
        else await this.$librarian.refreshOpen()
      } catch (error) {}
    },
    setWho(who) {
      this.who = who
      this.filter = 'all'
      this.everyone = null
      this.load()
    },
    async retry(r) {
      await this.$hapticsImpact()
      this.$set(this.busy, r.id, true)
      try {
        await this.$librarian.retry(r.id)
        this.$toast.info(`Looking for ${r.book?.title || 'it'} again`)
        await this.refresh()
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.$delete(this.busy, r.id)
      }
    },
    async cancel(r) {
      const { value } = await Dialog.confirm({
        title: 'Cancel this request?',
        message: `${r.book?.title || 'This audiobook'} won’t be downloaded.`,
        okButtonTitle: 'Cancel request',
        cancelButtonTitle: 'Keep it'
      })
      if (!value) return
      this.$set(this.busy, r.id, true)
      try {
        await this.$librarian.cancel(r.id)
        this.$toast.info(`Cancelled ${r.book?.title || 'the request'}`)
        if (this.who === 'everyone') await this.refresh()
      } catch (error) {
        this.$toast.error(error.message)
      } finally {
        this.$delete(this.busy, r.id)
      }
    }
  },
  mounted() {
    this.load()
  }
}
</script>
