package cn.zhuyetrip.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate

val Paper = Color(0xFFFFFCF3)
val Ink = Color(0xFF293D35)
val Green = Color(0xFF236354)
val Quiet = Color(0xFF778079)
val Line = Color(0xFFE3E5D9)
val Gold = Color(0xFFD8A345)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val store = DraftStore(this)
        val loaded = runCatching { AssetRouteRepository(this).read() }
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = Green, background = Paper, surface = Paper, onSurface = Ink)) {
                Surface(Modifier.fillMaxSize(), color = Paper) {
                    loaded.fold(onSuccess = { ZhuyeApp(it, store) }, onFailure = {
                        Column(Modifier.safeDrawingPadding().padding(28.dp)) {
                            Text("暂时没能打开路线", fontSize = 24.sp)
                            Text("请重新启动逐野。已有草稿会保留。")
                        }
                    })
                }
            }
        }
    }
}

@Composable fun ZhuyeApp(route: PublicRoute, store: DraftStore) {
    var tab by rememberSaveable { mutableStateOf(0) }
    var page by rememberSaveable { mutableStateOf("home") }
    var selected by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var date by rememberSaveable { mutableStateOf(LocalDate.now().plusDays(1).toString()) }
    var budget by rememberSaveable { mutableStateOf("600") }
    var activeId by rememberSaveable { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var drafts by remember { mutableStateOf(runCatching { store.all() }.getOrElse { error = "草稿暂时无法读取，原始记录已保留"; emptyList() }) }
    var deletePrompt by remember { mutableStateOf(false) }
    var about by remember { mutableStateOf(false) }
    val current = drafts.find { it.id == activeId }
    BackHandler(page != "home") { page = if (page == "form") "city" else "home"; error = null }
    Scaffold(
        containerColor = Paper,
        topBar = {
            Row(Modifier.statusBarsPadding().fillMaxWidth().padding(horizontal = 24.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically) {
                if (page != "home") TextButton(onClick = { page = if (page == "form") "city" else "home"; error = null }) { Text("‹ 返回", color = Green) }
                else Image(painterResource(R.drawable.bird), "逐野小飞鸟", Modifier.size(36.dp))
                Text("逐野", fontSize = 23.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { about = true }) { Text("试飞版 0.1", color = Quiet, fontSize = 11.sp) }
            }
        },
        bottomBar = {
            Column(Modifier.navigationBarsPadding()) {
                HorizontalDivider(color = Line)
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                    listOf("◎" to "发现", "▤" to "旅行", "⌁" to "足迹").forEachIndexed { i, (symbol, label) ->
                        Column(Modifier.weight(1f).clickable { tab = i; page = "home"; error = null }.padding(vertical = 5.dp),
                            horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(symbol, fontSize = 24.sp, color = if (tab == i) Green else Quiet)
                            Text(label, fontSize = 11.sp, color = if (tab == i) Green else Quiet,
                                fontWeight = if (tab == i) FontWeight.Bold else FontWeight.Normal)
                            if (tab == i) Box(Modifier.padding(top = 4.dp).size(4.dp).background(Green, RoundedCornerShape(4.dp)))
                        }
                    }
                }
            }
        }
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            error?.let { Text(it, color = Color(0xFFAB4634), modifier = Modifier.padding(vertical = 8.dp)) }
            when (page) {
                "city" -> {
                    CityPage(route, selected, onToggle = { id -> selected = ArrayList(if (id in selected) selected - id else selected + id) },
                        onPlan = { if (selected.isEmpty()) selected = ArrayList(route.stops.map { it.id }); page = "form"; error = null })
                }
                "form" -> {
                    Eyebrow("YOUR LITTLE ESCAPE")
                    Title("把心动，\n变成一次出发。")
                    Text("天津 · 北京出发 · 单日草稿", color = Quiet)
                    Spacer(Modifier.height(24.dp))
                    OutlinedTextField(date, { date = it }, label = { Text("出发日期 · YYYY-MM-DD") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(budget, { budget = it.filter(Char::isDigit).take(6) }, label = { Text("每人预算 · 元") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(24.dp))
                    Text("这次想去的地方", fontWeight = FontWeight.SemiBold)
                    Text(route.stops.filter { it.id in selected }.joinToString(" → ") { it.name }, color = Quiet, modifier = Modifier.padding(vertical = 12.dp))
                    Note("当前按选点顺序制作草稿，停留时长仅供参考。交通、票务、住宿及预算可行性尚未核验，保存后也能修改。")
                    Spacer(Modifier.height(20.dp))
                    Primary("保存旅行草稿") {
                        val validDate = runCatching { LocalDate.parse(date) }.getOrNull()
                        val amount = budget.toIntOrNull()
                        if (validDate == null || validDate.isBefore(LocalDate.now())) error = "请填写今天或之后的日期，例如 " + LocalDate.now()
                        else if (amount == null || amount !in 1..999999) error = "预算请填写 1 至 999999 元"
                        else {
                            runCatching {
                                val d = if (current != null) current.copy(date = date, budget = amount, stopIds = selected.toList())
                                    else DraftStore.create(route, date, amount, selected.toList())
                                store.save(d); drafts = store.all(); activeId = d.id
                            }.onSuccess { page = "draft"; tab = 1; error = null }.onFailure { error = "暂时保存失败，请稍后重试" }
                        }
                    }
                    Spacer(Modifier.height(30.dp))
                }
                "draft" -> if (current != null) {
                    Eyebrow("A WEEKEND OF YOUR OWN")
                    Title("天津，\n慢慢来就好。")
                    Text("旅行草稿 / 已保存在这台手机", color = Green, fontSize = 12.sp)
                    Spacer(Modifier.height(20.dp))
                    Hero()
                    Row(Modifier.fillMaxWidth().padding(vertical = 20.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Info("出发", current.date)
                        Info("每人预算", "¥" + current.budget)
                        Info("心动地点", current.stopIds.size.toString() + " 处")
                    }
                    Text("想走的路", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                    route.stops.filter { it.id in current.stopIds }.forEachIndexed { i, stop -> StopRow(i, stop, null) {} }
                    Note("草稿不代表已预订。地点间交通和开放信息请出行前核实；正式规划与随行功能将在后续版本接入。")
                    Spacer(Modifier.height(16.dp))
                    Primary("编辑这趟旅行") {
                        selected = ArrayList(current.stopIds); date = current.date; budget = current.budget.toString(); page = "city"; error = null
                    }
                    TextButton(onClick = { deletePrompt = true }, modifier = Modifier.fillMaxWidth()) { Text("删除这份草稿", color = Quiet) }
                } else { Text("找不到这份草稿，请返回旅行书架。") }
                else -> when (tab) {
                    0 -> {
                        Eyebrow("OUTSIDE THE EVERYDAY")
                        Title("轨道之外，\n生活之中。")
                        Text("从北京出发，找一个周末的去处。", color = Quiet, fontSize = 13.sp)
                        Spacer(Modifier.height(22.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("铁路目的地", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                            Text("7 座样板城市", fontSize = 11.sp, color = Quiet)
                        }
                        RailwayMap(onCity = { if (it == "天津") { activeId = null; selected = arrayListOf(); page = "city" } else error = it + "的资料正在整理，先从天津出发吧。" })
                        Note("铁路连接示意，非真实轨道。天津参考车程约 30–37 分钟，历史资料采集于 2026-11-22，不代表当天班次或余票。")
                        Spacer(Modifier.height(22.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("先去这里走走", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                            Text("01 / 天津", color = Green, fontSize = 12.sp)
                        }
                        Spacer(Modifier.height(14.dp))
                        Column(Modifier.border(1.dp, Line, RoundedCornerShape(18.dp)).clickable {
                            activeId = null; selected = arrayListOf(); page = "city"; error = null
                        }) {
                            Hero()
                            Column(Modifier.padding(18.dp)) {
                                Text("沿着海河，慢游天津", fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
                                Text("洋楼的影子，河边的风，和一顿热乎的早餐。", color = Quiet, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                                Text("城市漫步  /  建筑与烟火  /  看看路线 →", color = Green, fontSize = 11.sp, modifier = Modifier.padding(top = 16.dp))
                            }
                        }
                        Spacer(Modifier.height(28.dp))
                    }
                    1 -> {
                        Eyebrow("MY LITTLE JOURNEYS")
                        Title("下一次，\n想把自己交给哪里？")
                        Text("你的旅行草稿，都在这里。", color = Quiet, fontSize = 13.sp)
                        Spacer(Modifier.height(24.dp))
                        Primary("＋  创建新旅行") { activeId = null; selected = arrayListOf(); page = "city"; error = null }
                        if (drafts.isEmpty()) {
                            Spacer(Modifier.height(36.dp)); Text("书架还空着，\n第一趟旅行可以从天津开始。", color = Quiet, lineHeight = 27.sp)
                        }
                        drafts.forEach { d ->
                            Column(Modifier.padding(top = 16.dp).fillMaxWidth().border(1.dp, Line, RoundedCornerShape(16.dp))
                                .clickable { activeId = d.id; page = "draft" }.padding(20.dp)) {
                                Text("天津 · " + d.date, fontSize = 12.sp, color = Green)
                                Text(d.title, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(vertical = 10.dp))
                                Text(d.stopIds.size.toString() + " 个地点  ·  每人预算 ¥" + d.budget + "  ·  草稿", fontSize = 12.sp, color = Quiet)
                            }
                        }
                        Spacer(Modifier.height(28.dp))
                    }
                    2 -> {
                        Eyebrow("PLACES BECOME MEMORIES")
                        Title("走过的路，\n慢慢装订成书。")
                        Spacer(Modifier.height(20.dp))
                        listOf("足迹点亮地图" to "未来在这里点亮真正抵达的城市",
                            "心动地图" to "把想去的地方，留给未来的自己",
                            "旅行游记图书馆" to "一趟旅行，一本属于自己的书",
                            "足迹相册" to "让照片与亲自去过的地方相遇",
                            "一键朋友圈" to "用喜欢的模板，整理值得分享的瞬间").forEach { (a,b) ->
                            Column(Modifier.fillMaxWidth().padding(vertical = 15.dp)) {
                                Text(a, fontSize = 17.sp, fontWeight = FontWeight.Medium)
                                Text(b, color = Quiet, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                                Text("后续开放", fontSize = 10.sp, color = Green, modifier = Modifier.padding(top = 6.dp))
                            }
                            HorizontalDivider(color = Line)
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
    if (about) AlertDialog(onDismissRequest = { about = false }, title = { Text("逐野 · 首次试飞") },
        text = { Text("0.1.0 · 原生 Android 试用版\n\n已支持天津浏览、选点和本机草稿。尚未接入实时车次、AI 规划、登录或多人协作。\n\n草稿仅保存在本机。卸载或清除应用数据会删除记录。小程序公开路线接口已预留。") },
        confirmButton = { TextButton(onClick = { about = false }) { Text("继续出发") } })
    if (deletePrompt && current != null) AlertDialog(onDismissRequest = { deletePrompt = false },
        title = { Text("删除这份旅行草稿？") }, text = { Text("删除后无法恢复。") },
        confirmButton = { TextButton(onClick = {
            runCatching { store.delete(current.id); drafts = store.all() }.onSuccess { page = "home" }.onFailure { error = "删除失败，请重试" }
            deletePrompt = false
        }) { Text("确认删除") } },
        dismissButton = { TextButton(onClick = { deletePrompt = false }) { Text("保留") } })
}

@Composable fun Eyebrow(text: String) { Text(text, color = Green, fontSize = 9.sp, letterSpacing = 2.sp, modifier = Modifier.padding(top = 16.dp, bottom = 14.dp)) }
@Composable fun Title(text: String) { Text(text, fontSize = 33.sp, lineHeight = 45.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.padding(bottom = 12.dp)) }
@Composable fun Primary(text: String, onClick: () -> Unit) {
    Button(onClick = onClick, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth().height(52.dp)) { Text(text, fontSize = 15.sp) }
}
@Composable fun Hero() { Image(painterResource(R.drawable.tianjin_river), "天津海河与摩天轮插画", modifier = Modifier.fillMaxWidth().aspectRatio(360f/164f)) }
@Composable fun Note(text: String) { Text(text, color = Quiet, fontSize = 11.sp, lineHeight = 18.sp, modifier = Modifier.background(Color(0xFFF0F1E6), RoundedCornerShape(10.dp)).padding(12.dp)) }
@Composable fun Info(name: String, value: String) { Column { Text(name, color = Quiet, fontSize = 10.sp); Text(value, fontSize = 13.sp, color = Ink, modifier = Modifier.padding(top = 7.dp)) } }
@Composable fun CityPage(route: PublicRoute, selected: List<String>, onToggle: (String) -> Unit, onPlan: () -> Unit) {
    Eyebrow("TIANJIN / A SLOW DAY")
    Title("河边的风，\n刚好吹到天津。")
    Hero()
    Text("把喜欢的地方，放进这次旅行", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 24.dp, bottom = 8.dp))
    Text("点爱心选中；没有选点时，为你保留整条样板路线。", color = Quiet, fontSize = 11.sp)
    route.stops.forEachIndexed { i,s -> StopRow(i, s, s.id in selected) { onToggle(s.id) } }
    Note("内容为旧资料基础上的体验建议；目前只有天津样板。无实时开放、门票或预订承诺。停留时长不含交通与排队。")
    Spacer(Modifier.height(18.dp))
    Primary(if (selected.isEmpty()) "用这条路线，创建旅行" else "带着 " + selected.size + " 个心动出发") { onPlan() }
    Spacer(Modifier.height(28.dp))
}
@Composable fun StopRow(index: Int, stop: Stop, liked: Boolean?, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 17.dp), verticalAlignment = Alignment.Top) {
        Text((index+1).toString().padStart(2,'0'), color = Gold, fontSize = 12.sp, modifier = Modifier.padding(end = 16.dp, top = 5.dp))
        Column(Modifier.weight(1f)) {
            Text(stop.name, fontSize = 19.sp, fontWeight = FontWeight.Medium)
            Text(stop.category + "  ·  建议停留 " + stop.minutes + " 分钟", color = Green, fontSize = 10.sp, modifier = Modifier.padding(vertical = 6.dp))
            Text(stop.intro, color = Quiet, fontSize = 12.sp, lineHeight = 20.sp)
        }
        if (liked != null) TextButton(onClick = onClick, modifier = Modifier.width(52.dp)) { Text(if (liked) "♥" else "♡", fontSize = 25.sp, color = if (liked) Color(0xFFC16750) else Quiet) }
    }
    HorizontalDivider(color = Line)
}
