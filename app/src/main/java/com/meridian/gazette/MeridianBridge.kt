package com.meridian.gazette

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.os.Process
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class MeridianBridge(
    private val context: Context,
    private val onThemeBgChanged: ((Int) -> Unit)? = null,
    private val onFetchComplete: ((String, String) -> Unit)? = null,
    private val onRequestCalendarPermission: (() -> Unit)? = null,
    private val onImmersiveNavChanged: ((Boolean) -> Unit)? = null
) {

    private val iconCache = ConcurrentHashMap<String, String>()
    private val iconHatchCache = ConcurrentHashMap<String, String>()
    private val iconDiskDir: File by lazy {
        File(context.cacheDir, "copper_icons_v4").apply { mkdirs() }
    }
    private val iconHatchDiskDir: File by lazy {
        File(context.cacheDir, "copper_icons_hatch_v3").apply { mkdirs() }
    }
    private val photosDiskDir: File by lazy {
        File(context.filesDir, "meridian_photos").apply { mkdirs() }
    }
    private val netExecutor = Executors.newCachedThreadPool()

    private fun iconDiskFile(packageName: String): File {
        val safe = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        return File(iconDiskDir, "$safe.png")
    }

    private fun iconHatchDiskFile(packageName: String): File {
        val safe = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        return File(iconHatchDiskDir, "$safe.png")
    }

    fun shutdown() {
        try { netExecutor.shutdownNow() } catch (_: Throwable) {}
    }
    private val bayer4 = arrayOf(
        intArrayOf(0, 8, 2, 10),
        intArrayOf(12, 4, 14, 6),
        intArrayOf(3, 11, 1, 9),
        intArrayOf(15, 7, 13, 5)
    )


    fun getIconPngBytes(packageName: String, hatched: Boolean): ByteArray? {
        if (packageName.isBlank()) return null
        return try {
            val df = if (hatched) iconHatchDiskFile(packageName) else iconDiskFile(packageName)
            if (!df.isFile || df.length() !in 16L..131072L) {
                if (hatched) getAppIconHatchDataUrl(packageName) else getAppIconDataUrl(packageName)
            }
            if (df.isFile && df.length() in 16L..131072L) df.readBytes() else null
        } catch (_: Throwable) {
            null
        }
    }

    fun invalidatePackageIcon(packageName: String?) {
        if (packageName.isNullOrBlank()) {
            iconCache.clear()
            iconHatchCache.clear()
            try { iconDiskDir.listFiles()?.forEach { it.delete() } } catch (_: Throwable) {}
            try { iconHatchDiskDir.listFiles()?.forEach { it.delete() } } catch (_: Throwable) {}
        } else {
            iconCache.remove(packageName)
            iconHatchCache.remove(packageName)
            try { iconDiskFile(packageName).delete() } catch (_: Throwable) {}
            try { iconHatchDiskFile(packageName).delete() } catch (_: Throwable) {}
        }
    }

    @JavascriptInterface
    fun isNativeLauncher(): Boolean = true

    @JavascriptInterface
    fun setImmersiveNav(enabled: Boolean) {
        onImmersiveNavChanged?.invoke(enabled)
    }

    @JavascriptInterface
    fun setThemeBackground(colorStr: String) {
        try {
            val parsed = Color.parseColor(colorStr.trim())
            onThemeBgChanged?.invoke(parsed)
        } catch (_: Throwable) {}
    }

    private fun fetchUrlInternal(urlStr: String): String {
        var currentUrl = urlStr.trim()
        if (!currentUrl.startsWith("http://") && !currentUrl.startsWith("https://")) return ""
        val chromeUa = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
        for (hop in 0 until 5) {
            var conn: java.net.HttpURLConnection? = null
            try {
                val parsedUrl = java.net.URL(currentUrl)
                conn = (parsedUrl.openConnection() as java.net.HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 9000
                    readTimeout = 10000
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", chromeUa)
                    setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                    setRequestProperty("Accept-Language", "ja,en-US;q=0.9,en;q=0.8")
                }
                val code = conn.responseCode
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    val loc = conn.getHeaderField("Location")?.trim().orEmpty()
                    if (loc.isEmpty()) return ""
                    val nextUrl = java.net.URL(parsedUrl, loc).toString()
                    if (!nextUrl.startsWith("http://") && !nextUrl.startsWith("https://")) return ""
                    currentUrl = nextUrl
                    continue
                }
                if (code in 200..299) {
                    val maxBytes = 2 * 1024 * 1024
                    val baos = ByteArrayOutputStream()
                    val buf = ByteArray(8192)
                    var total = 0
                    conn.inputStream.use { input ->
                        while (total < maxBytes) {
                            val n = input.read(buf, 0, minOf(buf.size, maxBytes - total))
                            if (n <= 0) break
                            baos.write(buf, 0, n)
                            total += n
                        }
                    }
                    val bytes = baos.toByteArray()
                    val ct = conn.contentType.orEmpty()
                    val headAscii = String(bytes, 0, minOf(bytes.size, 2048), Charsets.ISO_8859_1)
                    val detected = Regex("charset\\s*=\\s*['\"]?([A-Za-z0-9._-]+)", RegexOption.IGNORE_CASE)
                        .find(ct)?.groupValues?.getOrNull(1)
                        ?: Regex("(?:encoding|charset)\\s*=\\s*['\"]?([A-Za-z0-9._-]+)", RegexOption.IGNORE_CASE)
                            .find(headAscii)?.groupValues?.getOrNull(1)
                    val charsetName = when (detected?.lowercase()) {
                        "shift_jis", "shift-jis", "sjis", "x-sjis", "ms932", "windows-31j" -> "Shift_JIS"
                        "euc-jp", "euc_jp" -> "EUC-JP"
                        "iso-2022-jp" -> "ISO-2022-JP"
                        null, "", "utf-8", "utf8" -> Charsets.UTF_8.name()
                        else -> detected
                    }
                    return try {
                        String(bytes, java.nio.charset.Charset.forName(charsetName))
                    } catch (_: Throwable) {
                        String(bytes, Charsets.UTF_8)
                    }
                }
                return ""
            } catch (_: Throwable) {
                return ""
            } finally {
                try { conn?.disconnect() } catch (_: Throwable) {}
            }
        }
        return ""
    }

    @JavascriptInterface
    fun fetchUrlTextAsync(reqId: String, urlStr: String) {
        netExecutor.execute {
            val result = fetchUrlInternal(urlStr)
            onFetchComplete?.invoke(reqId, result)
        }
    }

    @JavascriptInterface
    fun fetchUrlText(urlStr: String): String = fetchUrlInternal(urlStr)

    @JavascriptInterface
    fun getInstalledApps(): String {
        val pm = context.packageManager
        val selfPkg = context.packageName
        val seen = HashSet<String>()
        val list = ArrayList<Triple<String, String, String>>()

        // 1) Primary: LauncherApps API (matches Android system launcher list completely)
        try {
            val la = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as? LauncherApps
            val activities = la?.getActivityList(null, Process.myUserHandle()).orEmpty()
            for (info in activities) {
                val pkg = info.applicationInfo?.packageName ?: info.componentName?.packageName ?: continue
                if (pkg == selfPkg || !seen.add(pkg)) continue
                val label = info.label?.toString()?.trim().orEmpty()
                if (label.isEmpty()) continue
                val glyph = label.first().uppercaseChar().toString()
                list.add(Triple(label, pkg, glyph))
            }
        } catch (_: Throwable) {}

        // 2) Supplement: queryIntentActivities with MATCH_ALL for any remaining launcher intents
        try {
            val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
                addCategory(Intent.CATEGORY_LAUNCHER)
            }
            val resolved = pm.queryIntentActivities(mainIntent, PackageManager.MATCH_ALL)
            for (ri in resolved) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == selfPkg || !seen.add(pkg)) continue
                val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty()
                if (label.isEmpty()) continue
                val glyph = label.first().uppercaseChar().toString()
                list.add(Triple(label, pkg, glyph))
            }
        } catch (_: Throwable) {}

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
        try {
            val diskFile = iconDiskFile(packageName)
            if (diskFile.isFile && diskFile.length() in 16..131072) {
                val dataUrl = "data:image/png;base64," + Base64.encodeToString(diskFile.readBytes(), Base64.NO_WRAP)
                iconCache[packageName] = dataUrl
                return dataUrl
            }
        } catch (_: Throwable) {}
        return try {
            val drawable = context.packageManager.getApplicationIcon(packageName)
            val size = 96
            val src = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(src)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(canvas)

            val lumBuf = DoubleArray(size * size)
            val satBuf = IntArray(size * size)
            val alphaBuf = IntArray(size * size)
            for (y in 0 until size) {
                for (x in 0 until size) {
                    val px = src.getPixel(x, y)
                    val idx = y * size + x
                    alphaBuf[idx] = Color.alpha(px)
                    val r = Color.red(px)
                    val g = Color.green(px)
                    val b = Color.blue(px)
                    lumBuf[idx] = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
                    satBuf[idx] = maxOf(r, g, b) - minOf(r, g, b)
                }
            }
            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            for (y in 0 until size) {
                for (x in 0 until size) {
                    val idx = y * size + x
                    if (alphaBuf[idx] < 80) {
                        out.setPixel(x, y, Color.TRANSPARENT)
                        continue
                    }
                    val lum = lumBuf[idx]
                    var maxDiff = 0.0
                    var isOuterEdge = (x == 0 || y == 0 || x == size - 1 || y == size - 1)
                    val nxArr = intArrayOf(x - 1, x + 1, x, x)
                    val nyArr = intArrayOf(y, y, y - 1, y + 1)
                    for (k in 0 until 4) {
                        val nx = nxArr[k]
                        val ny = nyArr[k]
                        if (nx in 0 until size && ny in 0 until size) {
                            val nIdx = ny * size + nx
                            if (alphaBuf[nIdx] < 80) {
                                isOuterEdge = true
                            } else {
                                val diff = kotlin.math.abs(lum - lumBuf[nIdx])
                                if (diff > maxDiff) maxDiff = diff
                            }
                        }
                    }
                    // v56: Anti-blowout rotogravure — preserve colored & pastel logo midtones without washing out to white
                    val s = ((lum - 0.02) / 0.96).coerceIn(0.0, 1.0)
                    val gammaLum = Math.pow(s, 1.24)
                    val curved = gammaLum * gammaLum * (3.0 - 2.0 * gammaLum)
                    val tone = 0.52 * curved + 0.48 * gammaLum
                    val hash = ((x * 374761393 + y * 668265263) xor ((x * y) shl 3)) and 255
                    val paperGrain = ((hash / 255.0) - 0.5) * 0.12
                    val microScreen = (((bayer4[y and 3][x and 3] + 0.5) / 16.0) - 0.5) * 0.12
                    var inkDensity = ((1.0 - tone) * 1.12 + paperGrain + microScreen).coerceIn(0.0, 1.0)
                    if (satBuf[idx] > 18 && lum > 0.55) {
                        inkDensity = kotlin.math.max(inkDensity, 0.24 + (satBuf[idx] / 255.0) * 0.34)
                    }
                    if (maxDiff > 0.12) {
                        inkDensity = kotlin.math.max(inkDensity, (0.64 + maxDiff * 0.58).coerceAtMost(1.0))
                    }
                    if (isOuterEdge && lum > 0.68) {
                        inkDensity = kotlin.math.max(inkDensity, 0.56)
                    }
                    val outAlpha = if (inkDensity < 0.06) 0 else (Math.pow(inkDensity, 0.86) * 255.0).toInt().coerceIn(0, 255)
                    out.setPixel(x, y, if (outAlpha == 0) Color.TRANSPARENT else Color.argb(outAlpha, 18, 15, 11))
                }
            }
            src.recycle()
            val baos = ByteArrayOutputStream()
            out.compress(Bitmap.CompressFormat.PNG, 100, baos)
            out.recycle()
            val pngBytes = baos.toByteArray()
            try { iconDiskFile(packageName).writeBytes(pngBytes) } catch (_: Throwable) {}
            val dataUrl = "data:image/png;base64," + Base64.encodeToString(pngBytes, Base64.NO_WRAP)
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

    @JavascriptInterface
    fun getMediaStateJson(): String = MeridianNotificationService.getMediaStateJson()

    @JavascriptInterface
    fun mediaPlayPause(): Boolean = MeridianNotificationService.mediaPlayPause()

    @JavascriptInterface
    fun mediaNext(): Boolean = MeridianNotificationService.mediaNext()

    @JavascriptInterface
    fun mediaPrev(): Boolean = MeridianNotificationService.mediaPrev()

    @JavascriptInterface
    fun mediaSeekTo(posMs: Long): Boolean = MeridianNotificationService.mediaSeekTo(posMs)

    @JavascriptInterface
    fun openMediaApp(): Boolean {
        val pkg = MeridianNotificationService.getMediaPackage()
        if (pkg.isBlank()) return false
        return launchApp(pkg)
    }

    @JavascriptInterface
    fun requestCalendarPermission() {
        onRequestCalendarPermission?.invoke()
    }

    @JavascriptInterface
    fun getNextCalendarEventJson(): String {
        val obj = JSONObject()
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED
        obj.put("granted", granted)
        if (!granted) return obj.toString()
        return try {
            val now = System.currentTimeMillis()
            val end = now + 14L * 24L * 3600L * 1000L
            val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
            ContentUris.appendId(builder, now)
            ContentUris.appendId(builder, end)
            val projection = arrayOf(
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY,
                CalendarContract.Instances.EVENT_LOCATION
            )
            context.contentResolver.query(
                builder.build(),
                projection,
                "${CalendarContract.Instances.END} > ?",
                arrayOf(now.toString()),
                "${CalendarContract.Instances.BEGIN} ASC"
            )?.use { c ->
                if (c.moveToFirst()) {
                    obj.put("title", c.getString(0) ?: "")
                    obj.put("startMs", c.getLong(1))
                    obj.put("endMs", c.getLong(2))
                    obj.put("allDay", c.getInt(3) == 1)
                    obj.put("location", c.getString(4) ?: "")
                }
            }
            obj.toString()
        } catch (_: Throwable) {
            obj.toString()
        }
    }

    @JavascriptInterface
    fun getAppIconHatchDataUrl(packageName: String): String {
        iconHatchCache[packageName]?.let { return it }
        try {
            val df = iconHatchDiskFile(packageName)
            if (df.exists() && df.length() in 16L..131072L) {
                val dataUrl = "data:image/png;base64," + Base64.encodeToString(df.readBytes(), Base64.NO_WRAP)
                iconHatchCache[packageName] = dataUrl
                return dataUrl
            }
        } catch (_: Throwable) {}
        return try {
            val pm = context.packageManager
            val drawable = pm.getApplicationIcon(packageName)
            val size = 96
            val raw = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(raw)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(canvas)

            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val px = IntArray(size * size)
            raw.getPixels(px, 0, size, 0, 0, size, size)
            val lumArr = FloatArray(size * size)
            val alphaArr = IntArray(size * size)
            for (i in px.indices) {
                val c = px[i]
                alphaArr[i] = Color.alpha(c)
                lumArr[i] = (0.299f * Color.red(c) + 0.587f * Color.green(c) + 0.114f * Color.blue(c)) / 255f
            }

            val outPx = IntArray(size * size)
            for (y in 0 until size) {
                for (x in 0 until size) {
                    val idx = y * size + x
                    val a = alphaArr[idx]
                    if (a < 28) {
                        outPx[idx] = Color.TRANSPARENT
                        continue
                    }
                    val lum = lumArr[idx]
                    var maxDiff = 0f
                    var isOuterEdge = false
                    if (x > 0) {
                        if (alphaArr[idx - 1] < 28) isOuterEdge = true
                        else maxDiff = maxOf(maxDiff, kotlin.math.abs(lum - lumArr[idx - 1]))
                    } else isOuterEdge = true
                    if (x < size - 1) {
                        if (alphaArr[idx + 1] < 28) isOuterEdge = true
                        else maxDiff = maxOf(maxDiff, kotlin.math.abs(lum - lumArr[idx + 1]))
                    } else isOuterEdge = true
                    if (y > 0) {
                        if (alphaArr[idx - size] < 28) isOuterEdge = true
                        else maxDiff = maxOf(maxDiff, kotlin.math.abs(lum - lumArr[idx - size]))
                    } else isOuterEdge = true
                    if (y < size - 1) {
                        if (alphaArr[idx + size] < 28) isOuterEdge = true
                        else maxDiff = maxOf(maxDiff, kotlin.math.abs(lum - lumArr[idx + size]))
                    } else isOuterEdge = true

                    // v52: Distinct bold 45-degree woodcut/copperplate hatching (clearly visible at 26px)
                    val outAlpha = when {
                        isOuterEdge && lum > 0.55f -> 245
                        maxDiff > 0.15f -> 255
                        lum < 0.24f -> 255
                        lum < 0.54f -> if (((x + y) % 6 < 2) || ((x - y + 256) % 10 == 0)) 245 else 0
                        lum < 0.80f -> if ((x + y) % 7 < 2) 235 else 0
                        else -> 0
                    }
                    val scaledAlpha = ((outAlpha * a) / 255).coerceIn(0, 255)
                    outPx[idx] = if (scaledAlpha > 10) Color.argb(scaledAlpha, 18, 15, 11) else Color.TRANSPARENT
                }
            }
            out.setPixels(outPx, 0, size, 0, 0, size, size)
            val baos = ByteArrayOutputStream()
            out.compress(Bitmap.CompressFormat.PNG, 100, baos)
            raw.recycle()
            out.recycle()
            val bytes = baos.toByteArray()
            try { iconHatchDiskFile(packageName).writeBytes(bytes) } catch (_: Throwable) {}
            val dataUrl = "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            iconHatchCache[packageName] = dataUrl
            dataUrl
        } catch (_: Throwable) {
            ""
        }
    }

    @JavascriptInterface
    fun getRecentNotificationsJson(): String {
        return try { MeridianNotificationService.getRecentNotificationsJson() } catch (_: Throwable) { "[]" }
    }

    @JavascriptInterface
    fun getTelemetryJson(): String {
        val obj = JSONObject()
        try {
            val ifilter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            val bat = context.registerReceiver(null, ifilter)
            val level = bat?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = bat?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            val pct = if (level >= 0 && scale > 0) (level * 100) / scale else -1
            val status = bat?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val charging = (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
            obj.put("battery", pct)
            obj.put("charging", charging)
        } catch (_: Throwable) {
            obj.put("battery", -1)
            obj.put("charging", false)
        }
        try {
            var net = "OFFLINE"
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            if (cm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val active = cm.activeNetwork
                val caps = if (active != null) cm.getNetworkCapabilities(active) else null
                if (caps != null) {
                    net = when {
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WI-FI"
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "WIRE"
                        else -> "ONLINE"
                    }
                }
            }
            obj.put("network", net)
        } catch (_: Throwable) {
            obj.put("network", "UNKNOWN")
        }
        try {
            val stat = StatFs(Environment.getDataDirectory().path)
            val totalBytes = stat.blockCountLong * stat.blockSizeLong
            val availBytes = stat.availableBlocksLong * stat.blockSizeLong
            val usedBytes = (totalBytes - availBytes).coerceAtLeast(0L)
            val gb = 1024.0 * 1024.0 * 1024.0
            val freeGb = availBytes.toDouble() / gb
            val totalGb = totalBytes.toDouble() / gb
            val usedPct = if (totalBytes > 0L) ((usedBytes * 100L) / totalBytes).toInt() else 0
            obj.put("storageFreeGb", Math.round(freeGb * 10.0) / 10.0)
            obj.put("storageTotalGb", Math.round(totalGb * 10.0) / 10.0)
            obj.put("storagePct", usedPct)
        } catch (_: Throwable) {
            obj.put("storageFreeGb", 0.0)
            obj.put("storageTotalGb", 0.0)
            obj.put("storagePct", 0)
        }
        return obj.toString()
    }

    @JavascriptInterface
    fun getUpcomingCalendarEventsJson(maxCount: Int): String {
        val obj = JSONObject()
        val arr = JSONArray()
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED
        obj.put("granted", granted)
        obj.put("events", arr)
        if (!granted) return obj.toString()
        val cap = maxCount.coerceIn(1, 12)
        return try {
            val now = System.currentTimeMillis()
            val end = now + 7L * 24L * 3600L * 1000L
            val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
            ContentUris.appendId(builder, now)
            ContentUris.appendId(builder, end)
            val projection = arrayOf(
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY,
                CalendarContract.Instances.EVENT_LOCATION
            )
            context.contentResolver.query(
                builder.build(),
                projection,
                "${CalendarContract.Instances.END} > ?",
                arrayOf(now.toString()),
                "${CalendarContract.Instances.BEGIN} ASC"
            )?.use { c ->
                while (c.moveToNext() && arr.length() < cap) {
                    val ev = JSONObject()
                    ev.put("title", c.getString(0) ?: "")
                    ev.put("startMs", c.getLong(1))
                    ev.put("endMs", c.getLong(2))
                    ev.put("allDay", c.getInt(3) == 1)
                    ev.put("location", c.getString(4) ?: "")
                    arr.put(ev)
                }
            }
            obj.toString()
        } catch (_: Throwable) {
            obj.toString()
        }
    }

    @JavascriptInterface
    fun openAppInfo(packageName: String): Boolean {
        if (packageName.isBlank()) return false
        return try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:$packageName")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun requestUninstallApp(packageName: String): Boolean {
        if (packageName.isBlank()) return false
        return try {
            val intent = Intent(Intent.ACTION_DELETE).apply {
                data = Uri.parse("package:$packageName")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }


    @Volatile
    private var pendingShareJson: String = ""

    fun setPendingShareJson(json: String) {
        pendingShareJson = json
    }

    @JavascriptInterface
    fun consumePendingShareJson(): String {
        val out = pendingShareJson
        pendingShareJson = ""
        return out
    }

    @JavascriptInterface
    fun getClipboardText(): String {
        return try {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
            val clip = cm?.primaryClip
            if (clip != null && clip.itemCount > 0) {
                clip.getItemAt(0).coerceToText(context)?.toString()?.trim() ?: ""
            } else ""
        } catch (_: Exception) {
            ""
        }
    }

    @JavascriptInterface
    fun shareText(title: String, text: String): Boolean {
        if (text.isBlank()) return false
        return try {
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title.ifBlank { "THE MERIDIAN GAZETTE Backup" })
                putExtra(Intent.EXTRA_TEXT, text)
            }
            val chooser = Intent.createChooser(sendIntent, title.ifBlank { "バックアップを共有" }).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
            true
        } catch (_: Exception) {
            false
        }
    }


    // =========================================================
    // v68: PERMANENT NATIVE PHOTO VAULT (filesDir/meridian_photos)
    // Never cleared by WebView clearCache(true) or Photo Picker URI expiry
    // =========================================================
    private fun sanitizePhotoFileName(raw: String): String {
        val clean = raw.substringBefore('?').substringBefore('#').substringAfterLast('/').trim()
        val safe = clean.replace(Regex("[^a-zA-Z0-9._-]"), "")
        if (safe.isEmpty() || safe.startsWith(".") || safe.contains("..")) return ""
        return safe
    }

    fun getPhotoFile(fileName: String): File? {
        val safe = sanitizePhotoFileName(fileName)
        if (safe.isEmpty()) return null
        val f = File(photosDiskDir, safe)
        return if (f.isFile && f.length() > 0L) f else null
    }

    @JavascriptInterface
    fun beginPhotoUpload(ext: String): String {
        return try {
            val safeExt = ext.lowercase().replace(Regex("[^a-z0-9]"), "").ifBlank { "jpg" }.take(8)
            val id = "p_${System.currentTimeMillis()}_${(100000..999999).random()}.$safeExt"
            val f = File(photosDiskDir, id)
            if (f.exists()) f.delete()
            f.createNewFile()
            id
        } catch (_: Throwable) {
            ""
        }
    }

    @JavascriptInterface
    fun appendPhotoChunk(fileName: String, base64Chunk: String): Boolean {
        val safe = sanitizePhotoFileName(fileName)
        if (safe.isEmpty() || base64Chunk.isEmpty()) return false
        return try {
            val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
            if (bytes.isEmpty()) return true
            val f = File(photosDiskDir, safe)
            FileOutputStream(f, true).use { fos ->
                fos.write(bytes)
            }
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JavascriptInterface
    fun finishPhotoUpload(fileName: String): String {
        val safe = sanitizePhotoFileName(fileName)
        if (safe.isEmpty()) return ""
        return try {
            val f = File(photosDiskDir, safe)
            if (f.isFile && f.length() > 0L) {
                "https://appassets.androidplatform.net/photos/$safe"
            } else {
                try { f.delete() } catch (_: Throwable) {}
                ""
            }
        } catch (_: Throwable) {
            ""
        }
    }

    @JavascriptInterface
    fun abortPhotoUpload(fileName: String) {
        val safe = sanitizePhotoFileName(fileName)
        if (safe.isEmpty()) return
        try {
            val f = File(photosDiskDir, safe)
            if (f.exists()) f.delete()
        } catch (_: Throwable) {}
    }

}
