package com.meridian.gazette

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

class MeridianNotificationService : NotificationListenerService() {

    companion object {
        private val badgeMap = ConcurrentHashMap<String, Int>()
        @Volatile
        var onBadgesChanged: ((String) -> Unit)? = null

        fun getBadgesJson(): String {
            val obj = JSONObject()
            for ((pkg, count) in badgeMap) {
                if (count > 0) obj.put(pkg, count)
            }
            return obj.toString()
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        rebuildCounts()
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
