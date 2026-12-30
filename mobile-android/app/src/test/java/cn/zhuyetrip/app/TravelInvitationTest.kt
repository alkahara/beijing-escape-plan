package cn.zhuyetrip.app
import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class TravelInvitationTest {
    private val link="zhuye://join?invite=abcdefghijklmnop&service=https%3A%2F%2Fshared.example"
    @Test fun acceptedLinkRoutesOnlyToLocalJoinPage(){
        val path=TravelInvitation.path(Uri.parse(link))
        assertTrue(path!!.startsWith("/dev/journey/index.html?space=groups&"))
        assertTrue(path.contains("invite=abcdefghijklmnop"))
    }
    @Test fun invalidServicesAndAmbiguousCodesAreRejected(){
        for(value in listOf(link+"&invite=othercode12345678",link+"#fragment",link.replace("https%3A","http%3A"),link.replace("shared.example","user%3Apassword%40host"),"https://shared.example/"))
            assertNull(TravelInvitation.path(Uri.parse(value)))
        assertNull(TravelInvitation.path(null))
    }
}
