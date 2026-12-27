package com.meridian.gazette

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.os.SystemClock
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap

class MeridianNotificationService : NotificationListenerService() {

    private var sessionManager: MediaSessionManager? = null
    private var trackedController: MediaController? = null

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) {
            publishMediaState(trackedController)
        }
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            publishMediaState(trackedController)
        }
    }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        attachTopController(controllers)
    }

    companion object {
        private val badgeMap = ConcurrentHashMap<String, Int>()
        @Volatile var onBadgesChanged: ((String) -> Unit)? = null
        @Volatile var onMediaChanged: ((String) -> Unit)? = null
        @Volatile private var activeControllerRef: MediaController? = null
        @Volatile private var lastMediaJson: String = JSONObject().put("active", false).toString()
        @Volatile private var lastArtKey: String = ""
        @Volatile private var lastArtDataUrl: String = ""

        fun getBadgesJson(): String {
            val obj = JSONObject()
            for ((pkg, count) in badgeMap) {
                if (count > 0) obj.put(pkg, count)
            }
            return obj.toString()
        }

        fun getMediaStateJson(): String = lastMediaJson

        fun getMediaPackage(): String = activeControllerRef?.packageName ?: ""

        fun mediaPlayPause(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try {
                val st = ctrl.playbackState?.state
                if (st == PlaybackState.STATE_PLAYING) ctrl.transportControls.pause()
                else ctrl.transportControls.play()
                true
            } catch (_: Throwable) { false }
        }

        fun mediaNext(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try { ctrl.transportControls.skipToNext(); true } catch (_: Throwable) { false }
        }

        fun mediaPrev(): Boolean {
            val ctrl = activeControllerRef ?: return false
            return try { ctrl.transportControls.skipToPrevious(); true } catch (_: Throwable) { false }
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        rebuildCounts()
        initMediaSessions()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        detachMediaSessions()
    }

    override fun onDestroy() {
        super.onDestroy()
        detachMediaSessions()
    }

    private fun initMediaSessions() {
        try {
            val mgr = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return
            sessionManager = mgr
            val cn = ComponentName(this, MeridianNotificationService::class.java)
            mgr.addOnActiveSessionsChangedListener(sessionsListener, cn)
            attachTopController(mgr.getActiveSessions(cn))
        } catch (_: Throwable) {}
    }

    private fun detachMediaSessions() {
        try { sessionManager?.removeOnActiveSessionsChangedListener(sessionsListener) } catch (_: Throwable) {}
        try { trackedController?.unregisterCallback(controllerCallback) } catch (_: Throwable) {}
        trackedController = null
        activeControllerRef = null
    }

    private fun attachTopController(controllers: List<MediaController>?) {
        try { trackedController?.unregisterCallback(controllerCallback) } catch (_: Throwable) {}
        val list = controllers.orEmpty()
        val chosen = list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list.firstOrNull()
        trackedController = chosen
        activeControllerRef = chosen
        if (chosen != null) {
            try { chosen.registerCallback(controllerCallback) } catch (_: Throwable) {}
        }
        publishMediaState(chosen)
    }

    private fun publishMediaState(ctrl: MediaController?) {
        val obj = JSONObject()
        if (ctrl == null) {
            obj.put("active", false)
            lastMediaJson = obj.toString()
            onMediaChanged?.invoke(lastMediaJson)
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
            val isPlaying = (pbState == PlaybackState.STATE_PLAYING || pbState == PlaybackState.STATE_BUFFERING)
            var position = pb?.position ?: 0L
            if (isPlaying && pb != null && pb.lastPositionUpdateTime > 0L) {
                val elapsed = (SystemClock.elapsedRealtime() - pb.lastPositionUpdateTime).coerceAtLeast(0L)
                val speed = if (pb.playbackSpeed > 0f) pb.playbackSpeed else 1f
                position += (elapsed * speed).toLong()
                if (duration > 0L && position > duration) position = duration
            }
            val hasTrack = title.isNotBlank() || isPlaying

            var artUrl = ""
            if (hasTrack) {
                val artKey = "$title|$artist|$album"
                if (artKey == lastArtKey && lastArtDataUrl.isNotEmpty()) {
                    artUrl = lastArtDataUrl
                } else {
                    val bmp = md?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
                        ?: md?.getBitmap(MediaMetadata.METADATA_KEY_ART)
                        ?: md?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
                    if (bmp != null) {
                        val scaled = Bitmap.createScaledBitmap(bmp, 96, 96, true)
                        val baos = ByteArrayOutputStream()
                        scaled.compress(Bitmap.CompressFormat.PNG, 90, baos)
                        if (scaled != bmp) scaled.recycle()
                        artUrl = "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                        lastArtKey = artKey
                        lastArtDataUrl = artUrl
                    } else if (artKey != lastArtKey) {
                        lastArtKey = ""
                        lastArtDataUrl = ""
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
            obj.put("packageName", ctrl.packageName ?: "")
            obj.put("artDataUrl", artUrl)
            lastMediaJson = obj.toString()
            onMediaChanged?.invoke(lastMediaJson)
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
            for (sbn in active) {
                if (sbn.isOngoing) continue
                val pkg = sbn.packageName ?: continue
                next[pkg] = (next[pkg] ?: 0) + 1
            }
            badgeMap.clear()
            badgeMap.putAll(next)
            onBadgesChanged?.invoke(getBadgesJson())
        } catch (_: Throwable) {
            // Ignore transient listener disconnects
        }
    }
}
