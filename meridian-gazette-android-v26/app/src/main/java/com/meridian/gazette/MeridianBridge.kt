package com.meridian.gazette

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.os.BatteryManager
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap

class MeridianBridge(private val context: Context) {

    private val iconCache = ConcurrentHashMap<String, String>()
    private val bayer4 = arrayOf(
        intArrayOf(0, 8, 2, 10),
        intArrayOf(12, 4, 14, 6),
        intArrayOf(3, 11, 1, 9),
        intArrayOf(15, 7, 13, 5)
    )

    @JavascriptInterface
    fun isNativeLauncher(): Boolean = true

    @JavascriptInterface
    fun getInstalledApps(): String {
        val pm = context.packageManager
        val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val selfPkg = context.packageName
        val resolved = pm.queryIntentActivities(mainIntent, 0)
        val seen = HashSet<String>()
        val list = ArrayList<Triple<String, String, String>>()

        for (ri in resolved) {
            val pkg = ri.activityInfo?.packageName ?: continue
            if (pkg == selfPkg || !seen.add(pkg)) continue
            val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty()
            if (label.isEmpty()) continue
            val glyph = label.first().uppercaseChar().toString()
            list.add(Triple(label, pkg, glyph))
        }

        list.sortBy { it.first.lowercase() }

        val arr = JSONArray()
        for ((label, pkg, glyph) in list) {
            val item = JSONObject()
            item.put("id", "pkg_" + pkg.replace(".", "_"))
            item.put("name", label)
            item.put("pkg", pkg)
            item.put("glyph", glyph)
            item.put("cat", "端末")
            item.put("url", "android-app://$pkg")
            arr.put(item)
        }
        return arr.toString()
    }

    @JavascriptInterface
    fun getAppIconDataUrl(packageName: String): String {
        if (packageName.isBlank()) return ""
        iconCache[packageName]?.let { return it }
        return try {
            val drawable = context.packageManager.getApplicationIcon(packageName)
            val size = 48
            val src = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(src)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(canvas)

            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val ink = Color.argb(255, 24, 19, 12)
            for (y in 0 until size) {
                for (x in 0 until size) {
                    val px = src.getPixel(x, y)
                    val a = Color.alpha(px)
                    if (a < 80) {
                        out.setPixel(x, y, Color.TRANSPARENT)
                        continue
                    }
                    val r = Color.red(px)
                    val g = Color.green(px)
                    val b = Color.blue(px)
                    val lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
                    val threshold = (bayer4[y and 3][x and 3] + 0.5) / 16.0
                    // Slightly bias contrast so bright icons still etch crisp 1-bit silhouettes
                    val adjusted = (lum - 0.5) * 1.25 + 0.5
                    out.setPixel(x, y, if (adjusted < threshold) ink else Color.TRANSPARENT)
                }
            }
            src.recycle()
            val baos = ByteArrayOutputStream()
            out.compress(Bitmap.CompressFormat.PNG, 100, baos)
            out.recycle()
            val dataUrl = "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            iconCache[packageName] = dataUrl
            dataUrl
        } catch (_: Throwable) {
            iconCache[packageName] = ""
            ""
        }
    }

    @JavascriptInterface
    fun launchApp(packageName: String): Boolean {
        return try {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)
                ?: return false
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(launchIntent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JavascriptInterface
    fun openUrl(url: String): Boolean {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JavascriptInterface
    fun getBatteryJson(): String {
        val obj = JSONObject()
        try {
            val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val pct = if (level >= 0 && scale > 0) (level * 100) / scale else -1
            val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL
            obj.put("level", pct)
            obj.put("charging", charging)
        } catch (_: Throwable) {
            obj.put("level", -1)
            obj.put("charging", false)
        }
        return obj.toString()
    }

    @JavascriptInterface
    fun getUnreadBadgesJson(): String {
        return MeridianNotificationService.getBadgesJson()
    }

    @JavascriptInterface
    fun openHomeSettings() {
        try {
            val intent = Intent(Settings.ACTION_HOME_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (_: Throwable) {
            val intent = Intent(Settings.ACTION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    @JavascriptInterface
    fun openNotificationSettings() {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (_: Throwable) {
            // Ignore on restricted ROMs
        }
    }
}
