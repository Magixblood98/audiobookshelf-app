<template>
  <librarian-page title="Requests" tab="requests" :poll="hasActive" @poll="refresh" @retry="load">
    <div v-if="isAdmin" class="px-4 pt-4">
      <librarian-seg :options="[['mine', 'Mine'], ['everyone', 'Everyone’s']]" :value="who" @input="setWho" />
    </div>

    <p v-if="!openList && loading" class="py-8 text-center text-fg-muted">Loading…</p>
    <template v-else-if="openList">
      <h2 class="lib-section">In progress<span v-if="openList.length"> ({{ openList.length }})</span></h2>
      <div v-if="openList.length" class="border-t border-border">
        <librarian-request-row v-for="r in openList" :key="r.id" :request="r" :show-user="who === 'everyone'" :busy="!!busy[r.id]" @retry="retry(r)" @cancel="cancel(r)" />
      </div>
      <p v-else class="px-4 pb-2 text-sm text-fg-muted">
        Nothing on the way.
        <nuxt-link to="/librarian" replace class="lib-text-want font-semibold ml-1">Find an audiobook</nuxt-link>
      </p>

      <template v-if="doneList && doneList.length">
        <h2 class="lib-section mt-4">Finished</h2>
        <div class="border-t border-border">
          <librarian-request-row v-for="r in doneList" :key="r.id" :request="r" :show-user="who === 'everyone'" />
        </div>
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
    return { who: 'mine', everyone: null, loading: false, busy: {} }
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
    }
  },
  methods: {
    async load() {
      if (!this.$librarian.signedIn) return
      this.loading = true
      // For the admin switch and "From following …"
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
      this.everyone = null
      this.load()
    },
    async retry(r) {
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
