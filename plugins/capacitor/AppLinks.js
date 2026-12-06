import { registerPlugin, WebPlugin } from '@capacitor/core'

class AppLinksWeb extends WebPlugin {
  async isInstalled() {
    return { installed: false }
  }

  async open({ url }) {
    window.open(url, '_blank')
    return { opened: true }
  }
}

/** Is another app installed, and open a link in whichever app handles it (e.g. ntfy:// for Librarian notifications) */
const AppLinks = registerPlugin('AppLinks', {
  web: () => new AppLinksWeb()
})

export { AppLinks }
