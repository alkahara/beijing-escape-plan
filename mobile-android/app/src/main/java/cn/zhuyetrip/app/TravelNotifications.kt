package cn.zhuyetrip.app

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

object TravelNotifications {
    private const val STORE = "zhuye_travel_reminders"
    private const val CHANNEL = "travel-reminders"
    private fun preferences(context: Context) = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
    private fun pending(context: Context, code: Int, event: String): PendingIntent = PendingIntent.getBroadcast(
        context, code, Intent(context, TravelReminderReceiver::class.java).putExtra("event", event),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    @Synchronized fun schedule(context: Context, raw: String) {
        require(raw.length <= 400_000)
        val incoming = JSONArray(raw)
        require(incoming.length() <= 500)
        val preferences = preferences(context)
        val alarm = context.getSystemService(AlarmManager::class.java)
        val old = JSONArray(preferences.getString("scheduled", "[]"))
        for (i in 0 until old.length()) {
            val event = old.getJSONObject(i)
            alarm.cancel(pending(context, event.getInt("code"), event.getString("id")))
        }
        val fired = JSONObject(preferences.getString("fired", "{}") ?: "{}")
        val prepared = JSONArray()
        val used = mutableSetOf<Int>()
        val now = System.currentTimeMillis()
        for (i in 0 until incoming.length()) {
            val event = incoming.getJSONObject(i)
            val id = event.getString("id")
            val trip = event.getString("tripId")
            val at = event.getLong("at")
            require(id.length in 1..300 && Regex("[a-f0-9]{32}").matches(trip))
            if (at <= now || at > now + 45L * 24 * 60 * 60 * 1000 || fired.has(id)) continue
            var code = id.hashCode() and Int.MAX_VALUE
            while (!used.add(code)) code = (code + 1) and Int.MAX_VALUE
            prepared.put(JSONObject().put("id", id).put("tripId", trip).put("at", at).put("code", code)
                .put("title", event.getString("title").take(120)).put("body", event.getString("body").take(300)))
        }
        preferences.edit().putString("scheduled", prepared.toString()).apply()
        for (i in 0 until prepared.length()) {
            val event = prepared.getJSONObject(i)
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, event.getLong("at"), pending(context, event.getInt("code"), event.getString("id")))
        }
    }

    @Synchronized fun deliver(context: Context, id: String) {
        val preferences = preferences(context)
        val events = JSONArray(preferences.getString("scheduled", "[]"))
        val event = (0 until events.length()).map { events.getJSONObject(it) }.firstOrNull { it.getString("id") == id } ?: return
        val fired = JSONObject(preferences.getString("fired", "{}") ?: "{}")
        if (fired.has(id)) return
        fired.put(id, System.currentTimeMillis())
        val keys = fired.keys().asSequence().toList().sortedBy { fired.optLong(it) }
        keys.take((keys.size - 1000).coerceAtLeast(0)).forEach { fired.remove(it) }
        preferences.edit().putString("fired", fired.toString()).apply()
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "旅行提醒", NotificationManager.IMPORTANCE_DEFAULT))
        val intent = Intent(context, WebActivity::class.java).putExtra("tripId", event.getString("tripId"))
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val click = PendingIntent.getActivity(context, event.getInt("code"), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(cn.zhuyetrip.app.R.drawable.ic_notification)
            .setContentTitle(event.getString("title"))
            .setContentText(event.getString("body"))
            .setStyle(NotificationCompat.BigTextStyle().bigText(event.getString("body")))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true).setContentIntent(click).build()
        runCatching { manager.notify(event.getInt("code"), notification) }
    }

    fun restore(context: Context) {
        runCatching { schedule(context, preferences(context).getString("scheduled", "[]") ?: "[]") }
    }
}

class TravelReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) TravelNotifications.restore(context)
        else intent.getStringExtra("event")?.let { TravelNotifications.deliver(context, it) }
    }
}
