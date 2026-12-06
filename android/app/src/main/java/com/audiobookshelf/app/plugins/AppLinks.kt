package com.audiobookshelf.app.plugins

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Working with other apps: whether one is installed (it must be listed under <queries> in the manifest), and
 * opening a link in whichever app handles it, e.g. ntfy://ntfy.sh/<topic> to subscribe to Librarian
 * notifications in the ntfy app, or market:// for the Play Store.
 */
@CapacitorPlugin(name = "AppLinks")
class AppLinks : Plugin() {
  private val tag = "AppLinks"

  @PluginMethod
  fun isInstalled(call: PluginCall) {
    val pkg = call.getString("package")
    if (pkg.isNullOrEmpty()) {
      call.reject("No package given")
      return
    }
    val installed = try {
      context.packageManager.getPackageInfo(pkg, 0)
      true
    } catch (e: PackageManager.NameNotFoundException) {
      false
    }
    val ret = JSObject()
    ret.put("installed", installed)
    call.resolve(ret)
  }

  /** Resolves { opened: false } when no installed app handles the link */
  @PluginMethod
  fun open(call: PluginCall) {
    val url = call.getString("url")
    if (url.isNullOrEmpty()) {
      call.reject("No link given")
      return
    }
    val ret = JSObject()
    try {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.startActivity(intent)
      ret.put("opened", true)
    } catch (e: ActivityNotFoundException) {
      Log.w(tag, "No app opens $url")
      ret.put("opened", false)
    } catch (e: Exception) {
      Log.e(tag, "Couldn't open $url", e)
      ret.put("opened", false)
    }
    call.resolve(ret)
  }
}
