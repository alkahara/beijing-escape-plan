package cn.zhuyetrip.app
import android.content.Context
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import java.io.File

object LegacyRuntime {
    @Synchronized fun start(context: Context): String {
        val root = File(context.filesDir, "legacy-web")
        val stamp = File(root, ".assets-version")
        if (!stamp.exists() || stamp.readText() != "0.6.0") {
            copyAssets(context, "legacy", root)
            stamp.writeText("0.6.0")
        }
        val route = File(context.filesDir, "public-route.json")
        context.assets.open("public-route.json").use { input -> route.outputStream().use { input.copyTo(it) } }
        if (!Python.isStarted()) Python.start(AndroidPlatform(context.applicationContext))
        val port = Python.getInstance().getModule("zhuye_runtime")
            .callAttr("start", root.absolutePath, File(context.filesDir,"bird.sqlite3").absolutePath, route.absolutePath).toInt()
        return "http://127.0.0.1:$port"
    }
    private fun copyAssets(context: Context, path: String, destination: File) {
        val children = context.assets.list(path) ?: error("Missing asset $path")
        if (children.isEmpty()) {
            destination.parentFile?.mkdirs()
            context.assets.open(path).use { input -> destination.outputStream().use { input.copyTo(it) } }
        } else {
            check(destination.exists() || destination.mkdirs())
            children.forEach { name -> copyAssets(context, "$path/$name", File(destination, name)) }
        }
    }
}
