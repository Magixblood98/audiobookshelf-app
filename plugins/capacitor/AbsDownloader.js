import { registerPlugin, WebPlugin } from '@capacitor/core'

class AbsDownloaderWeb extends WebPlugin {
  constructor() {
    super()
  }
  async cancelDownloadItem() {
    return { cancelled: false }
  }
  async cancelAllDownloads() {
    return { cancelled: false }
  }
  async retryDownloadItem() {
    return { retried: false }
  }
  async getDownloadItems() {
    return { items: [] }
  }
}

const AbsDownloader = registerPlugin('AbsDownloader', {
  web: () => new AbsDownloaderWeb()
})

export { AbsDownloader }
