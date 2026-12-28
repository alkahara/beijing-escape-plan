package cn.zhuyetrip.app
import androidx.test.core.app.ApplicationProvider
import android.content.Context
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TravelDataTest {
    private lateinit var context: Context
    @Before fun setup() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("zhuye_local_v1", Context.MODE_PRIVATE).edit().clear().commit()
    }
    @Test fun publicAssetLoadsAndMatchesContract() {
        val route = AssetRouteRepository(context).read()
        assertEquals("tj-haihe-01", route.id)
        assertEquals(6, route.stops.size)
        assertEquals(305, route.stops.sumOf { it.minutes })
        assertEquals("天津之眼", route.stops.last().name)
    }
    @Test fun saveReopenEditAndDeleteDoNotDuplicateOrLoseOtherDrafts() {
        val route = AssetRouteRepository(context).read()
        val a = DraftStore.create(route,"2027-01-02",600,listOf("haihe"))
        val b = DraftStore.create(route,"2027-01-03",900,listOf("yifeng"))
        DraftStore(context).save(a); DraftStore(context).save(b)
        val reopened = DraftStore(context)
        assertEquals(listOf(b,a), reopened.all())
        reopened.save(a.copy(budget=700))
        assertEquals(2, DraftStore(context).all().size)
        assertEquals(700, DraftStore(context).all().first().budget)
        reopened.delete(a.id)
        assertEquals(listOf(b), DraftStore(context).all())
    }
    @Test fun failedValidationDoesNotOverwriteSavedDrafts() {
        val route = AssetRouteRepository(context).read()
        val a = DraftStore.create(route,"2027-01-02",600,listOf("haihe"))
        val store = DraftStore(context)
        store.save(a)
        assertThrows(IllegalArgumentException::class.java) { store.save(a.copy(budget=0)) }
        assertThrows(IllegalArgumentException::class.java) { store.save(a.copy(stopIds=emptyList())) }
        assertEquals(listOf(a), store.all())
    }
    @Test fun launcherActivityCanCreateAndResume() {
        val activity = Robolectric.buildActivity(MainActivity::class.java).setup()
        assertNotNull(activity.get().window.decorView)
        activity.pause().stop().destroy()
    }
}
