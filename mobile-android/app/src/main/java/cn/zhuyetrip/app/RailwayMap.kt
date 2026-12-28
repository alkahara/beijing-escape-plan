package cn.zhuyetrip.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private data class CityPoint(val name: String, val x: Float, val y: Float)
private val points = listOf(CityPoint("北京", .48f,.11f), CityPoint("天津", .65f,.35f),
    CityPoint("大同",.10f,.20f), CityPoint("石家庄·正定",.17f,.51f), CityPoint("济南",.52f,.64f),
    CityPoint("青岛",.84f,.75f), CityPoint("洛阳",.14f,.86f), CityPoint("秦皇岛",.82f,.13f))
@Composable fun RailwayMap(onCity: (String) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 14.dp).height(240.dp).background(Color(0xFFF0F1E6), RoundedCornerShape(16.dp))) {
        val w=maxWidth; val h=maxHeight
        Canvas(Modifier.fillMaxSize()) {
            val origin=Offset(size.width*points[0].x,size.height*points[0].y)
            points.drop(1).forEach { p ->
                val target=Offset(size.width*p.x,size.height*p.y)
                drawLine(if(p.name=="天津") Green else Color(0xFFBAC9B9),origin,target,if(p.name=="天津") 5f else 2.5f)
                drawCircle(Paper,8f,target); drawCircle(if(p.name=="天津") Green else Color(0xFF92AA96),5f,target)
            }
            drawCircle(Green,8f,origin)
        }
        points.forEach { p ->
            Column(Modifier.offset(x=w*p.x-24.dp,y=h*p.y+9.dp).clickable { if(p.name!="北京") onCity(p.name) }.padding(3.dp)) {
                Text(p.name, fontSize=if(p.name=="北京") 12.sp else 11.sp, color=if(p.name=="天津") Green else Ink,
                    fontWeight=if(p.name=="天津" || p.name=="北京") FontWeight.Bold else FontWeight.Normal)
                if(p.name=="天津") Text("约30–37分钟",fontSize=8.sp,color=Green)
            }
        }
        Text("北京出发 · 铁路连接示意",Modifier.padding(12.dp),color=Quiet,fontSize=8.sp)
    }
}
