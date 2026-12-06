<template>
  <div v-if="info && (info.series || info.author)" class="flex flex-wrap gap-2 mt-3">
    <button v-if="info.series" type="button" class="lib-btn small lib-follow max-w-full" :class="{ on: !!info.series_follow }" :disabled="busy" :aria-pressed="String(!!info.series_follow)" @click="toggle('series')">
      <span class="material-symbols">{{ info.series_follow ? 'check' : 'add' }}</span>
      <span class="truncate">{{ info.series_follow ? 'Following series' : 'Follow series' }} {{ info.series }}</span>
    </button>
    <button v-if="info.author" type="button" class="lib-btn small lib-follow max-w-full" :class="{ on: !!info.author_follow }" :disabled="busy" :aria-pressed="String(!!info.author_follow)" @click="toggle('author')">
      <span class="material-symbols">{{ info.author_follow ? 'check' : 'person_add' }}</span>
      <span class="truncate">{{ info.author_follow ? 'Following' : 'Follow' }} {{ info.author }}</span>
    </button>
  </div>
</template>

<script>
import { Dialog } from '@capacitor/dialog'

/** On a book's page: follow its series (every book you don't have, then new ones) or its author (new releases) */
export default {
  props: {
    libraryItemId: String
  },
  data() {
    return { info: null, busy: false }
  },
  computed: {
    signedIn() {
      return !!this.$store.state.user.user && !!this.$store.state.user.serverConnectionConfig
    }
  },
  watch: {
    libraryItemId() {
      this.load()
    },
    signedIn(now) {
      if (now && !this.info) this.load()
    }
  },
  methods: {
    async load() {
      this.info = null
      const id = this.libraryItemId
      if (!id || !this.signedIn) return
      try {
        const info = await this.$librarian.itemFollow(id)
        if (id === this.libraryItemId) this.info = info
      } catch (error) {
        // Offline, or no Librarian on this server: no buttons
      }
    },
    async toggle(scope) {
      const key = `${scope}_follow`
      const current = this.info[key]
      const name = scope === 'series' ? this.info.series : this.info.author
      if (!current) {
        const { value } = await Dialog.confirm({
          title: `Follow ${name}?`,
          message: scope === 'series' ? 'Every released book in the series that isn’t in your library will be requested now, and new ones when they come out.' : `New audiobooks by ${name} will be requested when they come out. Books already out aren’t requested.`,
          okButtonTitle: 'Follow',
          cancelButtonTitle: 'Cancel'
        })
        if (!value) return
      }
      this.busy = true
      try {
        if (current) {
          await this.$librarian.unfollow(current.id)
          this.info = { ...this.info, [key]: null }
          this.$toast.info(`Stopped following ${name}`)
        } else {
          const follow = await this.$librarian.follow({ library_item_id: this.libraryItemId, scope })
          if (follow?.id) this.info = { ...this.info, [key]: follow }
          else await this.load()
          this.$toast.success(scope === 'series' ? `Following ${name}. Missing books show up in Librarian → Requests within a few minutes.` : `Following ${name}. New releases will be requested when they come out.`)
        }
      } catch (error) {
        this.$toast.error(error.offline ? 'Couldn’t reach your server.' : error.message)
      } finally {
        this.busy = false
      }
    }
  },
  mounted() {
    this.load()
  }
}
</script>
