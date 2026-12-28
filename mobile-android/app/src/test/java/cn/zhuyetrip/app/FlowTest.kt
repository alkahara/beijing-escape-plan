package cn.zhuyetrip.app
import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.*
import androidx.test.core.app.ApplicationProvider
import android.content.Context
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class FlowTest {
    @get:Rule val ui = createComposeRule()
    @Test fun visitorCanCreateAndReopenDraft() {
        val ctx = ApplicationProvider.getApplicationContext<Context>()
        ctx.getSharedPreferences("zhuye_local_v1",Context.MODE_PRIVATE).edit().clear().commit()
        val route=AssetRouteRepository(ctx).read()
        val store=DraftStore(ctx)
        ui.setContent { MaterialTheme { ZhuyeApp(route,store) } }
        ui.onNodeWithText("沿着海河，慢游天津").performScrollTo().performClick()
        ui.onNodeWithText("用这条路线，创建旅行").performScrollTo().performClick()
        ui.onNodeWithText("保存旅行草稿").performScrollTo().performClick()
        ui.onNodeWithText("旅行草稿 / 已保存在这台手机").assertExists()
        assertEquals(1, DraftStore(ctx).all().size)
        ui.onNodeWithText("旅行",useUnmergedTree=true).performClick()
        ui.onNodeWithText("沿着海河，慢游天津").performScrollTo().performClick()
        ui.onNodeWithText("旅行草稿 / 已保存在这台手机").assertExists()
    }
}
