package cn.zhuyetrip.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TravelNotificationsTest {
    private lateinit var context: Context
    @Before fun setup() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("zhuye_travel_reminders", Context.MODE_PRIVATE).edit().clear().commit()
    }
    private fun event(id: String, trip: String) = JSONObject().put("id", id).put("tripId", trip)
        .put("title", "天津").put("body", "预约提醒").put("at", System.currentTimeMillis() + 3600000)
    private fun scheduled() = JSONArray(context.getSharedPreferences("zhuye_travel_reminders", Context.MODE_PRIVATE).getString("scheduled", "[]"))
    @Test fun twoTripsCanBeScheduledAndOneCanBePaused() {
        val a = event("one", "a".repeat(32))
        val b = event("two", "b".repeat(32))
        TravelNotifications.schedule(context, JSONArray().put(a).put(b).toString())
        assertEquals(2, scheduled().length())
        TravelNotifications.schedule(context, JSONArray().put(b).toString())
        assertEquals(1, scheduled().length())
        assertEquals("b".repeat(32), scheduled().getJSONObject(0).getString("tripId"))
    }
    @Test fun ordinaryEventCannotBeDeliveredOrScheduledTwice() {
        val event = event("node-one", "a".repeat(32))
        TravelNotifications.schedule(context, JSONArray().put(event).toString())
        TravelNotifications.deliver(context, "node-one")
        TravelNotifications.schedule(context, JSONArray().put(event).toString())
        assertEquals(0, scheduled().length())
    }
    @Test fun quietCancelsAllFutureEventsAndRestoreKeepsEmptyState() {
        TravelNotifications.schedule(context, JSONArray().put(event("one", "a".repeat(32))).toString())
        TravelNotifications.schedule(context, "[]")
        TravelNotifications.restore(context)
        assertEquals(0, scheduled().length())
    }
}
