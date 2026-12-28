package com.meridian.gazette

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import android.app.Notification
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class MeridianNotificationService : NotificationListenerService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val artExecutor = Executors.newSingleThreadExecutor()
    private var sessionManager: MediaSessionManager? = null
    private var trackedController: MediaController? = null

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) {
            publishMediaState(trackedController)
        }
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            publishMediaState(trackedController)
        }
        override fun onQueueChanged(queue: MutableList<MediaSession.QueueItem>?) {
            prewarmQueueArt(queue)
        }
        override fun onSessionDestroyed() {
            refreshSessionsFromSystem()
        }
    }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        attachTopController(controllers)
    }

    companion object {
        private val badgeMap = ConcurrentHashMap<String, Int>()
        private val artCache = ConcurrentHashMap<String, String>()
        private val inflightArtKeys = ConcurrentHashMap.newKeySet<String>()
        @Volatile var onBadgesChanged: ((String) -> Unit)? = null
        @Volatile var onMediaChanged: ((String) -> Unit)? = null
        @Volatile var onNotificationsChanged: ((String) -> Unit)? = null
        @Volatile private var serviceRef: MeridianNotificationService? = null
        @Volatile private var activeControllerRef: MediaController? = null
        @Volatile private var lastMediaJson: String = JSONObject().put("active", false).toString()
        @Volatile private var lastNotificationsJson: String = "[]"

        fun getBadgesJson(): String {
            val obj = JSONObject()
            for ((pkg, count) in badgeMap) {
                if (count > 0) obj.put(pkg, count)
            }
            return obj.toString()
        }

        fun getMediaStateJson(): String {
            serviceRef?.refreshLiveMediaSnapshot()
            return lastMediaJson
        }

        fun getRecentNotificationsJson(): String = lastNotificationsJson

        fun getMediaPackage(): String = activeControllerRef?.packageName ?: ""

        private fun schedulePush() {
            serviceRef?.scheduleLivePush()
        }

        fun mediaPlayPause(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try {
                val st = ctrl.playbackState?.state
                if (st == PlaybackState.STATE_PLAYING) {
                    ctrl.transportControls.pause()
                } else {
                    ctrl.transportControls.play()
                }
                schedulePush()
                true
            } catch (_: Throwable) { false }
        }

        fun mediaNext(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try { ctrl.transportControls.skipToNext(); schedulePush(); true } catch (_: Throwable) { false }
        }

        fun mediaPrev(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try { ctrl.transportControls.skipToPrevious(); schedulePush(); true } catch (_: Throwable) { false }
        }

        fun mediaSeekTo(posMs: Long): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try {
                ctrl.transportControls.seekTo(posMs.coerceAtLeast(0L))
                schedulePush()
                true
            } catch (_: Throwable) { false }
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        serviceRef = this
        rebuildCounts()
        mainHandler.post { initMediaSessions() }
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        if (serviceRef === this) serviceRef = null
        mainHandler.post { detachMediaSessions() }
    }

    override fun onDestroy() {
        super.onDestroy()
        if (serviceRef === this) serviceRef = null
        detachMediaSessions()
        try { artExecutor.shutdownNow() } catch (_: Throwable) {}
    }

    private fun initMediaSessions() {
        try {
            val mgr = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return
            sessionManager = mgr
            val cn = ComponentName(this, MeridianNotificationService::class.java)
            try { mgr.removeOnActiveSessionsChangedListener(sessionsListener) } catch (_: Throwable) {}
            mgr.addOnActiveSessionsChangedListener(sessionsListener, cn, mainHandler)
            attachTopController(mgr.getActiveSessions(cn))
        } catch (_: Throwable) {}
    }

    private fun refreshSessionsFromSystem() {
        try {
            val mgr = sessionManager ?: (getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager) ?: return
            sessionManager = mgr
            val cn = ComponentName(this, MeridianNotificationService::class.java)
            attachTopController(mgr.getActiveSessions(cn))
        } catch (_: Throwable) {}
    }

    fun scheduleLivePush() {
        mainHandler.postDelayed({ refreshSessionsFromSystem() }, 220L)
        mainHandler.postDelayed({ refreshSessionsFromSystem() }, 700L)
    }

    fun refreshLiveMediaSnapshot() {
        try {
            val mgr = sessionManager ?: (getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager)
            if (mgr != null) {
                sessionManager = mgr
                val cn = ComponentName(this, MeridianNotificationService::class.java)
                val list = mgr.getActiveSessions(cn).orEmpty()
                val chosen = list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list.firstOrNull()
                if (chosen !== trackedController) {
                    mainHandler.post { attachTopController(list) }
                }
                publishMediaState(chosen, notifyJs = false)
                return
            }
        } catch (_: Throwable) {}
        val ctrl = trackedController ?: activeControllerRef
        if (ctrl != null) publishMediaState(ctrl, notifyJs = false)
    }

    private fun detachMediaSessions() {
        try { sessionManager?.removeOnActiveSessionsChangedListener(sessionsListener) } catch (_: Throwable) {}
        try { trackedController?.unregisterCallback(controllerCallback) } catch (_: Throwable) {}
        trackedController = null
        activeControllerRef = null
    }

    private fun attachTopController(controllers: List<MediaController>?) {
        val list = controllers.orEmpty()
        val chosen = list.firstOrNull {
            val st = it.playbackState?.state
            st == PlaybackState.STATE_PLAYING || st == PlaybackState.STATE_BUFFERING
        } ?: list.firstOrNull()

        if (chosen !== trackedController) {
            try { trackedController?.unregisterCallback(controllerCallback) } catch (_: Throwable) {}
            trackedController = chosen
            activeControllerRef = chosen
            if (chosen != null) {
                try { chosen.registerCallback(controllerCallback, mainHandler) } catch (_: Throwable) {}
                prewarmQueueArt(chosen.queue)
            }
        }
        publishMediaState(chosen, notifyJs = true)
    }

    private fun encodeBitmapToDataUrl(bmp: Bitmap): String {
        val scaled = Bitmap.createScaledBitmap(bmp, 224, 224, true)
        val baos = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.PNG, 90, baos)
        if (scaled != bmp) scaled.recycle()
        return "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    }

    private fun cacheArt(key: String, dataUrl: String) {
        if (key.isBlank() || dataUrl.isBlank()) return
        if (artCache.size > 48) {
            val firstKey = artCache.keys().nextElement()
            if (firstKey != null) artCache.remove(firstKey)
        }
        artCache[key] = dataUrl
    }

    private fun fetchUriBitmapAsync(cacheKey: String, uriStr: String, notifyAfter: Boolean) {
        if (cacheKey.isBlank() || uriStr.isBlank()) return
        if (artCache.containsKey(cacheKey) || !inflightArtKeys.add(cacheKey)) return
        artExecutor.execute {
            var loaded = ""
            try {
                val bmp: Bitmap? = if (uriStr.startsWith("http://") || uriStr.startsWith("https://")) {
                    var conn: HttpURLConnection? = null
                    try {
                        conn = (URL(uriStr).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 4000
                            readTimeout = 4000
                            instanceFollowRedirects = true
                        }
                        if (conn.responseCode in 200..299) {
                            conn.inputStream.use { BitmapFactory.decodeStream(it) }
                        } else null
                    } finally {
                        try { conn?.disconnect() } catch (_: Throwable) {}
                    }
                } else {
                    contentResolver.openInputStream(Uri.parse(uriStr))?.use { BitmapFactory.decodeStream(it) }
                }
                if (bmp != null) {
                    loaded = encodeBitmapToDataUrl(bmp)
                    bmp.recycle()
                }
            } catch (_: Throwable) {
            } finally {
                inflightArtKeys.remove(cacheKey)
            }
            if (loaded.isNotEmpty()) {
                cacheArt(cacheKey, loaded)
                if (notifyAfter) {
                    mainHandler.post { publishMediaState(trackedController, notifyJs = true) }
                }
            }
        }
    }

    private fun prewarmQueueArt(queue: List<MediaSession.QueueItem>?) {
        val items = queue?.take(4) ?: return
        if (items.isEmpty()) return
        artExecutor.execute {
            for (qi in items) {
                try {
                    val desc = qi.description ?: continue
                    val t = desc.title?.toString()?.trim().orEmpty()
                    val sub = desc.subtitle?.toString()?.trim().orEmpty()
                    if (t.isBlank()) continue
                    val qKey = "trk|$t|$sub"
                    if (artCache.containsKey(qKey)) continue
                    val iconBmp = desc.iconBitmap
                    if (iconBmp != null) {
                        cacheArt(qKey, encodeBitmapToDataUrl(iconBmp))
                    } else {
                        val iconUri = desc.iconUri?.toString().orEmpty()
                        if (iconUri.isNotBlank()) fetchUriBitmapAsync(qKey, iconUri, notifyAfter = false)
                    }
                } catch (_: Throwable) {}
            }
        }
    }

    private fun publishMediaState(ctrl: MediaController?, notifyJs: Boolean = true) {
        val obj = JSONObject()
        if (ctrl == null) {
            obj.put("active", false)
            lastMediaJson = obj.toString()
            if (notifyJs) onMediaChanged?.invoke(lastMediaJson)
            return
        }
        try {
            val md = ctrl.metadata
            val pb = ctrl.playbackState
            val title = md?.getString(MediaMetadata.METADATA_KEY_TITLE)
                ?: md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) ?: ""
            val artist = md?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                ?: md?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: ""
            val album = md?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
            val duration = md?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
            val pbState = pb?.state ?: PlaybackState.STATE_NONE
            val isPlaying = (pbState == PlaybackState.STATE_PLAYING)
            val speed = if (pb != null && pb.playbackSpeed > 0f) pb.playbackSpeed else 1f
            var position = pb?.position ?: 0L
            if (isPlaying && pb != null && pb.lastPositionUpdateTime > 0L) {
                val elapsed = (SystemClock.elapsedRealtime() - pb.lastPositionUpdateTime).coerceAtLeast(0L)
                position += (elapsed * speed).toLong()
                if (duration > 0L && position > duration) position = duration
            }
            val hasTrack = title.isNotBlank() || isPlaying

            var artUrl = ""
            if (hasTrack) {
                val albumKey = if (album.isNotBlank()) "alb|$album|$artist" else "trk|$title|$artist"
                val trackKey = "trk|$title|$artist"
                val cached = artCache[albumKey] ?: artCache[trackKey]
                if (!cached.isNullOrEmpty()) {
                    artUrl = cached
                } else {
                    val bmp = md?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
                        ?: md?.getBitmap(MediaMetadata.METADATA_KEY_ART)
                        ?: md?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
                    if (bmp != null) {
                        artUrl = encodeBitmapToDataUrl(bmp)
                        cacheArt(albumKey, artUrl)
                        cacheArt(trackKey, artUrl)
                    } else {
                        val artUri = md?.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
                            ?: md?.getString(MediaMetadata.METADATA_KEY_ART_URI)
                            ?: md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)
                            ?: ""
                        if (artUri.isNotBlank()) {
                            fetchUriBitmapAsync(albumKey, artUri, notifyAfter = true)
                        }
                    }
                }
            }

            obj.put("active", hasTrack)
            obj.put("isPlaying", isPlaying)
            obj.put("title", title)
            obj.put("artist", artist)
            obj.put("album", album)
            obj.put("positionMs", position)
            obj.put("durationMs", duration)
            obj.put("playbackSpeed", speed.toDouble())
            obj.put("packageName", ctrl.packageName ?: "")
            obj.put("artDataUrl", artUrl)
            lastMediaJson = obj.toString()
            if (notifyJs) onMediaChanged?.invoke(lastMediaJson)
        } catch (_: Throwable) {}
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        super.onNotificationPosted(sbn)
        rebuildCounts()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        super.onNotificationRemoved(sbn)
        rebuildCounts()
    }

    private fun rebuildCounts() {
        try {
            val next = HashMap<String, Int>()
            val active = activeNotifications ?: emptyArray()
            val sorted = active.filter { !it.isOngoing && !it.packageName.isNullOrBlank() }
                .sortedByDescending { it.postTime }
            val arr = JSONArray()
            val pm = packageManager
            val myPkg = packageName
            for (sbn in sorted) {
                val pkg = sbn.packageName ?: continue
                next[pkg] = (next[pkg] ?: 0) + 1
                val isNoisePkg = (
                    pkg == myPkg ||
                    pkg == "com.android.systemui" ||
                    pkg == "android" ||
                    pkg == "com.samsung.android.app.smartcapture" ||
                    pkg == "com.sec.android.app.screenrecorder"
                )
                if (arr.length() < 20 && !isNoisePkg) {
                    val notif = sbn.notification ?: continue
                    if (notif.category == Notification.CATEGORY_TRANSPORT) continue
                    val extras = notif.extras
                    val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
                    if (title.equals("MediaOngoingActivity", ignoreCase = true)) continue
                    val text = (
                        extras?.getCharSequence(Notification.EXTRA_TEXT)
                            ?: extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
                            ?: extras?.getCharSequence(Notification.EXTRA_SUB_TEXT)
                        )?.toString()?.trim().orEmpty()
                    if (title.isBlank() && text.isBlank()) continue
                    val appName = try {
                        val ai = pm.getApplicationInfo(pkg, 0)
                        pm.getApplicationLabel(ai)?.toString()?.trim().orEmpty()
                    } catch (_: Throwable) {
                        pkg.substringAfterLast('.')
                    }
                    val item = JSONObject()
                    item.put("pkg", pkg)
                    item.put("appName", if (appName.isNotBlank()) appName else pkg.substringAfterLast('.'))
                    item.put("title", title.take(80))
                    item.put("text", text.replace(Regex("\\s+"), " ").take(140))
                    item.put("timeMs", sbn.postTime)
                    item.put("key", sbn.key ?: "$pkg:${sbn.id}")
                    arr.put(item)
                }
            }
            badgeMap.clear()
            badgeMap.putAll(next)
            lastNotificationsJson = arr.toString()
            onBadgesChanged?.invoke(getBadgesJson())
            onNotificationsChanged?.invoke(lastNotificationsJson)
        } catch (_: Throwable) {
            // Ignore transient listener disconnects
        }
    }
}
