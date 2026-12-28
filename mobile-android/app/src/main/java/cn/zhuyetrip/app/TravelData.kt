package cn.zhuyetrip.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID

data class Stop(val id: String, val name: String, val category: String, val minutes: Int, val intro: String)
data class PublicRoute(val id: String, val version: Int, val cityId: String, val title: String, val stops: List<Stop>)
data class Draft(val id: String, val title: String, val date: String, val budget: Int, val stopIds: List<String>)

interface PublicRouteRepository { fun read(): PublicRoute }
class AssetRouteRepository(private val context: Context) : PublicRouteRepository {
    override fun read(): PublicRoute = parseRoute(context.assets.open("public-route.json").bufferedReader().use { it.readText() })
}
fun parseRoute(text: String): PublicRoute {
    val obj = JSONObject(text)
    val arr = obj.getJSONArray("stops")
    val stops = (0 until arr.length()).map { i ->
        val s = arr.getJSONObject(i)
        Stop(s.getString("id"), s.getString("name"), s.getString("category"), s.getInt("minutes"), s.getString("intro"))
    }
    require(stops.isNotEmpty() && stops.map { it.id }.distinct().size == stops.size)
    require(stops.all { it.minutes > 0 })
    return PublicRoute(obj.getString("id"), obj.getInt("version"), obj.getString("cityId"), obj.getString("title"), stops)
}
class DraftStore(context: Context) {
    private val prefs = context.getSharedPreferences("zhuye_local_v1", Context.MODE_PRIVATE)
    fun all(): List<Draft> {
        val array = JSONArray(prefs.getString("drafts", "[]"))
        return (0 until array.length()).map { i ->
            val d = array.getJSONObject(i)
            val ids = d.getJSONArray("stopIds")
            Draft(d.getString("id"), d.getString("title"), d.getString("date"), d.getInt("budget"),
                (0 until ids.length()).map { ids.getString(it) })
        }
    }
    fun save(draft: Draft) {
        require(draft.stopIds.isNotEmpty())
        require(draft.budget in 1..999999)
        LocalDate.parse(draft.date)
        val list = all().filterNot { it.id == draft.id }.toMutableList()
        list.add(0, draft)
        write(list)
    }
    fun delete(id: String) = write(all().filterNot { it.id == id })
    private fun write(list: List<Draft>) {
        val array = JSONArray()
        list.forEach { d ->
            array.put(JSONObject().put("id", d.id).put("title", d.title).put("date", d.date)
                .put("budget", d.budget).put("stopIds", JSONArray(d.stopIds)))
        }
        check(prefs.edit().putString("drafts", array.toString()).commit()) { "保存失败，请检查手机剩余空间" }
    }
    companion object {
        fun create(route: PublicRoute, date: String, budget: Int, ids: List<String>) =
            Draft(UUID.randomUUID().toString(), route.title, date, budget, ids)
    }
}
