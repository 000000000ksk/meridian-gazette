package com.meridian.gazette

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.View
import android.view.ViewTreeObserver
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.FileInputStream
import java.net.URLDecoder

class MainActivity : AppCompatActivity() {
    @Volatile private var isWebReady = false
    @Volatile private var immersiveNavEnabled = false
    private var lastInsetTopDp = 0
    private var rawInsetBottomDp = 0
    private var lastImeBottomDp = 0
    private var lastImeVisible = false

    private lateinit var webView: WebView
    private lateinit var bridge: MeridianBridge
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var packageReceiverRegistered = false
    private var imeLayoutListener: ViewTreeObserver.OnGlobalLayoutListener? = null

    private val packageReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val pkg = intent?.data?.schemeSpecificPart
            if (::bridge.isInitialized) bridge.invalidatePackageIcon(pkg)
            if (::webView.isInitialized) {
                runOnUiThread {
                    webView.evaluateJavascript(
                        "(function(){ if (window.meridianOnPackagesChanged) window.meridianOnPackagesChanged(); })();",
                        null
                    )
                }
            }
        }
    }

    private val calendarPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        if (::webView.isInitialized) {
            runOnUiThread {
                webView.evaluateJavascript(
                    "(function(){ if (window.meridianOnCalendarChanged) window.meridianOnCalendarChanged(); })();",
                    null
                )
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val data = result.data
        val uris = ArrayList<Uri>()
        val clip = data?.clipData
        if (clip != null && clip.itemCount > 0) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i).uri?.let { uris.add(it) }
            }
        } else {
            data?.data?.let { uris.add(it) }
        }
        callback.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // v62: Prevent beige/white flash on launch or resume by restoring last active theme paper color immediately
        val bootPrefsEarly = getSharedPreferences("meridian_boot", Context.MODE_PRIVATE)
        val initialPaper = bootPrefsEarly.getInt("last_theme_bg", Color.parseColor("#E6DCC3"))
        window.decorView.setBackgroundColor(initialPaper)
        applySystemBarAppearance(initialPaper)
        immersiveNavEnabled = bootPrefsEarly.getBoolean("immersive_nav", false)
        applyImmersiveNav(immersiveNavEnabled)

        bridge = MeridianBridge(
            context = this,
            onThemeBgChanged = { colorInt ->
                try { bootPrefsEarly.edit().putInt("last_theme_bg", colorInt).apply() } catch (_: Throwable) {}
                runOnUiThread {
                    window.decorView.setBackgroundColor(colorInt)
                    applySystemBarAppearance(colorInt)
                    if (::webView.isInitialized) webView.setBackgroundColor(Color.TRANSPARENT)
                }
            },
            onFetchComplete = { reqId, text ->
                if (::webView.isInitialized) {
                    val qId = JSONObject.quote(reqId)
                    val qText = JSONObject.quote(text)
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "(function(){ if (window.__meridianNativeFetchDone) window.__meridianNativeFetchDone($qId, $qText); })();",
                            null
                        )
                    }
                }
            },
            onRequestCalendarPermission = {
                runOnUiThread {
                    try { calendarPermissionLauncher.launch(Manifest.permission.READ_CALENDAR) } catch (_: Throwable) {}
                }
            },
            onImmersiveNavChanged = { enabled ->
                try { bootPrefsEarly.edit().putBoolean("immersive_nav", enabled).apply() } catch (_: Throwable) {}
                runOnUiThread {
                    applyImmersiveNav(enabled)
                }
            }
        )
        handleShareIntent(intent, pushImmediately = false)

        webView = WebView(this)
        webView.setBackgroundColor(Color.TRANSPARENT)
        setContentView(webView)
        val updateImeFromInsetsOrFrame = { rootInsets: WindowInsetsCompat? ->
            try {
                val density = resources.displayMetrics.density.coerceAtLeast(1f)
                val decor = window.decorView
                var topDp = lastInsetTopDp
                var rawBottomDp = rawInsetBottomDp
                var insetsImePx = 0
                var insetsImeVis = false
                if (rootInsets != null) {
                    val bars = rootInsets.getInsets(WindowInsetsCompat.Type.systemBars())
                    topDp = Math.round(bars.top / density)
                    rawBottomDp = Math.round(bars.bottom / density)
                    val ime = rootInsets.getInsets(WindowInsetsCompat.Type.ime())
                    insetsImePx = ime.bottom
                    insetsImeVis = rootInsets.isVisible(WindowInsetsCompat.Type.ime()) || ime.bottom > 0
                }
                val visRect = Rect()
                decor.getWindowVisibleDisplayFrame(visRect)
                val decorH = decor.height
                val frameDiffPx = if (decorH > 0 && visRect.bottom > 0) (decorH - visRect.bottom).coerceAtLeast(0) else 0
                val navBarPx = Math.round(rawBottomDp * density)
                val fallbackImePx = if (frameDiffPx > navBarPx + Math.round(100f * density)) frameDiffPx else 0
                val finalImePx = maxOf(insetsImePx, fallbackImePx)
                val imeVisible = insetsImeVis || fallbackImePx > 0
                val imeDp = if (imeVisible) Math.round(finalImePx / density) else 0
                if (topDp != lastInsetTopDp || rawBottomDp != rawInsetBottomDp) {
                    lastInsetTopDp = topDp
                    rawInsetBottomDp = rawBottomDp
                    pushInsetsToWeb()
                }
                if (imeDp != lastImeBottomDp || imeVisible != lastImeVisible) {
                    lastImeBottomDp = imeDp
                    lastImeVisible = imeVisible
                    pushImeToWeb()
                }
            } catch (_: Throwable) {}
        }
        ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { v, insets ->
            updateImeFromInsetsOrFrame(insets)
            ViewCompat.onApplyWindowInsets(v, insets)
        }
        val glListener = ViewTreeObserver.OnGlobalLayoutListener {
            updateImeFromInsetsOrFrame(ViewCompat.getRootWindowInsets(window.decorView))
        }
        imeLayoutListener = glListener
        window.decorView.viewTreeObserver.addOnGlobalLayoutListener(glListener)
        ViewCompat.requestApplyInsets(window.decorView)

        val makeIconHandler = { hatched: Boolean ->
            WebViewAssetLoader.PathHandler { path ->
                try {
                    val raw = path.substringBefore('?').removeSuffix(".png")
                    val pkg = URLDecoder.decode(raw, "UTF-8").trim()
                    val bytes = if (pkg.isNotEmpty()) bridge.getIconPngBytes(pkg, hatched) else null
                    if (bytes != null && bytes.isNotEmpty()) {
                        WebResourceResponse("image/png", null, ByteArrayInputStream(bytes)).apply {
                            responseHeaders = mapOf("Cache-Control" to "public, max-age=604800")
                        }
                    } else null
                } catch (_: Throwable) { null }
            }
        }
        val photoHandler = WebViewAssetLoader.PathHandler { path ->
            try {
                val raw = path.substringBefore('?').substringBefore('#')
                val decoded = URLDecoder.decode(raw, "UTF-8").trim()
                val file = if (decoded.isNotEmpty()) bridge.getPhotoFile(decoded) else null
                if (file != null) {
                    val lower = file.name.lowercase()
                    val mime = when {
                        lower.endsWith(".png") -> "image/png"
                        lower.endsWith(".gif") -> "image/gif"
                        lower.endsWith(".webp") -> "image/webp"
                        lower.endsWith(".svg") -> "image/svg+xml"
                        lower.endsWith(".bmp") -> "image/bmp"
                        lower.endsWith(".avif") -> "image/avif"
                        lower.endsWith(".mp4") || lower.endsWith(".m4v") -> "video/mp4"
                        lower.endsWith(".webm") -> "video/webm"
                        else -> "image/jpeg"
                    }
                    WebResourceResponse(mime, null, FileInputStream(file)).apply {
                        responseHeaders = mapOf(
                            "Cache-Control" to "public, max-age=31536000, immutable",
                            "Access-Control-Allow-Origin" to "*"
                        )
                    }
                } else null
            } catch (_: Throwable) { null }
        }
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/icons/", makeIconHandler(false))
            .addPathHandler("/icons-hatch/", makeIconHandler(true))
            .addPathHandler("/photos/", photoHandler)
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
        }

        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.addJavascriptInterface(bridge, "AndroidBridge")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val types = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() }.orEmpty()
                val isImageOnly = types.isNotEmpty() && types.all { it.startsWith("image/") }
                val isMediaOnly = types.isNotEmpty() && types.all {
                    it.startsWith("image/") || it.startsWith("video/")
                }
                val allowMulti = fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE

                // v45: For photos / GIFs / loop videos, prefer Android Photo Picker (Google Photos integrated)
                // to avoid DocumentsUI ("*/*") cache issues on devices where only Google Photos works reliably.
                if (isMediaOnly && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    try {
                        val pickerIntent = Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                            if (isImageOnly) {
                                type = "image/*"
                            }
                            if (allowMulti) {
                                putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit())
                            }
                        }
                        fileChooserLauncher.launch(pickerIntent)
                        return true
                    } catch (_: Throwable) {
                        // Fall through to Google Photos / gallery chooser below
                    }
                }

                return try {
                    val intent = if (isMediaOnly) {
                        Intent(Intent.ACTION_PICK).apply {
                            type = "image/*"
                            if (!isImageOnly) {
                                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/mp4", "video/webm"))
                            }
                            if (allowMulti) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    } else {
                        Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                            if (allowMulti) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    }
                    fileChooserLauncher.launch(
                        Intent.createChooser(intent, if (isMediaOnly) "写真・動画を選択" else "ファイルを選択")
                    )
                    true
                } catch (_: Throwable) {
                    try {
                        val fallback = fileChooserParams?.createIntent()
                        if (fallback != null) {
                            fileChooserLauncher.launch(fallback)
                            true
                        } else {
                            this@MainActivity.filePathCallback?.onReceiveValue(null)
                            this@MainActivity.filePathCallback = null
                            false
                        }
                    } catch (_: Throwable) {
                        this@MainActivity.filePathCallback?.onReceiveValue(null)
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
        }

        webView.setOnTouchListener { _, _ -> !isWebReady }
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushInsetsToWeb()
                pushImeToWeb()
                view?.postDelayed({ isWebReady = true }, 180L)
            }

            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                if (url.startsWith("https://appassets.androidplatform.net/")) {
                    return false
                }
                if (url.startsWith("android-app://")) {
                    val pkg = url.removePrefix("android-app://").trim()
                    bridge.launchApp(pkg)
                    return true
                }
                return try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(intent)
                    true
                } catch (_: Throwable) {
                    true
                }
            }
        }

        try {
            val swController = ServiceWorkerController.getInstance()
            swController.serviceWorkerWebSettings.cacheMode = WebSettings.LOAD_DEFAULT
            swController.setServiceWorkerClient(object : ServiceWorkerClient() {
                override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            })
        } catch (_: Throwable) {}
        val bootPrefs = getSharedPreferences("meridian_boot", Context.MODE_PRIVATE)
        val cacheEpoch = 78
        if (bootPrefs.getInt("cache_epoch", 0) != cacheEpoch) {
            webView.clearCache(true)
            bootPrefs.edit().putInt("cache_epoch", cacheEpoch).apply()
        }
        isWebReady = false
        webView.loadUrl("https://appassets.androidplatform.net/assets/meridian/index.html")
        webView.postDelayed({ isWebReady = true }, 2500L)

        val pkgFilter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        ContextCompat.registerReceiver(this, packageReceiver, pkgFilter, ContextCompat.RECEIVER_NOT_EXPORTED)
        packageReceiverRegistered = true

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ return window.meridianHandleBack ? window.meridianHandleBack() : false; })();",
                    null
                )
            }
        })
    }

    override fun onStart() {
        super.onStart()
        MeridianNotificationService.onBadgesChanged = { json ->
            if (::webView.isInitialized) {
                val quoted = JSONObject.quote(json)
                runOnUiThread {
                    webView.evaluateJavascript(
                        "(function(){ if (window.meridianOnBadgesChanged) window.meridianOnBadgesChanged($quoted); })();",
                        null
                    )
                }
            }
        }
        MeridianNotificationService.onMediaChanged = { json ->
            if (::webView.isInitialized) {
                val quoted = JSONObject.quote(json)
                runOnUiThread {
                    webView.evaluateJavascript(
                        "(function(){ if (window.meridianOnMediaChanged) window.meridianOnMediaChanged($quoted); })();",
                        null
                    )
                }
            }
        }
        MeridianNotificationService.onNotificationsChanged = { json ->
            if (::webView.isInitialized) {
                val quoted = JSONObject.quote(json)
                runOnUiThread {
                    webView.evaluateJavascript(
                        "(function(){ if (window.meridianOnNotificationsChanged) window.meridianOnNotificationsChanged($quoted); })();",
                        null
                    )
                }
            }
        }
    }

    override fun onStop() {
        super.onStop()
        MeridianNotificationService.onBadgesChanged = null
        MeridianNotificationService.onMediaChanged = null
        MeridianNotificationService.onNotificationsChanged = null
    }

    override fun onDestroy() {
        super.onDestroy()
        imeLayoutListener?.let {
            try { window.decorView.viewTreeObserver.removeOnGlobalLayoutListener(it) } catch (_: Throwable) {}
        }
        imeLayoutListener = null
        if (::bridge.isInitialized) bridge.shutdown()
        if (packageReceiverRegistered) {
            try { unregisterReceiver(packageReceiver) } catch (_: Throwable) {}
            packageReceiverRegistered = false
        }
    }

    private fun extractSharePayloadJson(intent: Intent?): String? {
        if (intent == null || intent.action != Intent.ACTION_SEND) return null
        val type = intent.type ?: ""
        if (!type.startsWith("text/")) return null
        val rawText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim() ?: ""
        val rawSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim() ?: ""
        if (rawText.isEmpty() && rawSubject.isEmpty()) return null
        val urlMatch = Regex("https?://\\S+").find(rawText)
        val url = urlMatch?.value ?: ""
        val cleanText = if (url.isNotEmpty()) rawText.replace(url, "").trim() else rawText
        return JSONObject().apply {
            put("title", rawSubject)
            put("text", if (cleanText.isNotEmpty()) cleanText else rawText)
            put("url", url)
            put("receivedAt", System.currentTimeMillis())
        }.toString()
    }

    private fun handleShareIntent(intent: Intent?, pushImmediately: Boolean): Boolean {
        val payload = extractSharePayloadJson(intent) ?: return false
        if (::bridge.isInitialized) bridge.setPendingShareJson(payload)
        if (pushImmediately && ::webView.isInitialized) {
            val quoted = JSONObject.quote(payload)
            runOnUiThread {
                webView.evaluateJavascript(
                    "(function(){ if (window.meridianOnSharedText) window.meridianOnSharedText($quoted); })();",
                    null
                )
            }
        }
        return true
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (handleShareIntent(intent, pushImmediately = true)) return
        if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "(function(){ if (window.meridianOnHomePress) window.meridianOnHomePress(); })();",
                null
            )
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveNav(immersiveNavEnabled)
        }
    }

    private fun applySystemBarAppearance(bgColorInt: Int) {
        try {
            WindowCompat.setDecorFitsSystemWindows(window, false)
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.isNavigationBarContrastEnforced = false
            }
            val lum = 0.299 * Color.red(bgColorInt) + 0.587 * Color.green(bgColorInt) + 0.114 * Color.blue(bgColorInt)
            val isLight = lum > 140.0
            val ctrl = WindowCompat.getInsetsController(window, window.decorView)
            ctrl.isAppearanceLightStatusBars = isLight
            ctrl.isAppearanceLightNavigationBars = isLight
        } catch (_: Throwable) {}
    }

    private fun applyImmersiveNav(enabled: Boolean) {
        immersiveNavEnabled = enabled
        try {
            val ctrl = WindowCompat.getInsetsController(window, window.decorView)
            if (enabled) {
                ctrl.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                ctrl.hide(WindowInsetsCompat.Type.navigationBars())
            } else {
                ctrl.show(WindowInsetsCompat.Type.navigationBars())
            }
            pushInsetsToWeb()
        } catch (_: Throwable) {}
    }

    private fun pushInsetsToWeb() {
        if (!::webView.isInitialized) return
        val topPx = lastInsetTopDp
        val bottomPx = if (immersiveNavEnabled) 0 else rawInsetBottomDp
        runOnUiThread {
            try {
                webView.evaluateJavascript(
                    "(function(){ var r=document.documentElement.style; r.setProperty('--android-inset-top','${topPx}px'); r.setProperty('--android-inset-bottom','${bottomPx}px'); })();",
                    null
                )
            } catch (_: Throwable) {}
        }
    }

    private fun pushImeToWeb() {
        if (!::webView.isInitialized) return
        val imePx = lastImeBottomDp
        val visibleFlag = if (lastImeVisible) "true" else "false"
        runOnUiThread {
            try {
                webView.evaluateJavascript(
                    "(function(){ var r=document.documentElement.style; r.setProperty('--android-ime-bottom','${imePx}px'); if (window.meridianOnImeInsetsChanged) window.meridianOnImeInsetsChanged(${imePx}, ${visibleFlag}); })();",
                    null
                )
            } catch (_: Throwable) {}
        }
    }

    override fun onResume() {
        super.onResume()
        applyImmersiveNav(immersiveNavEnabled)
        if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "(function(){ if (window.meridianSyncAndroid) window.meridianSyncAndroid(); })();",
                null
            )
        }
    }
}
