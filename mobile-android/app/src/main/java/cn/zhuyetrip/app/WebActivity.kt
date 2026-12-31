package cn.zhuyetrip.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.print.PrintManager
import android.speech.RecognizerIntent
import android.util.Base64
import android.webkit.*
import android.widget.*
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.io.File

class WebActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var status: TextView
    private lateinit var progress: ProgressBar
    private var base = ""
    private var local = ""
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private var pendingPhotoPicker: Intent? = null
    private var capture: Uri? = null
    private var pendingBytes: ByteArray? = null
    private var permissionRequest: PermissionRequest? = null
    private var geoCallback: GeolocationPermissions.Callback? = null
    private var geoOrigin = ""
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        if (!allowed) toast("系统通知未开启")
    }
    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uris = if (result.resultCode == RESULT_OK) {
            val clip = result.data?.clipData
            if (clip != null) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else (result.data?.data ?: capture)?.let { arrayOf(it) }
        } else null
        pendingFile?.onReceiveValue(uris)
        pendingFile = null
        capture = null
    }
    private val savePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val bytes = pendingBytes
        pendingBytes = null
        if (result.resultCode == RESULT_OK && bytes != null) result.data?.data?.let { uri ->
            runCatching { contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("无法打开文件") }
                .onSuccess { toast("已保存") }.onFailure { toast("未能保存，请重试") }
        }
    }
    private val voice = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val text = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        val script = if (result.resultCode == RESULT_OK && text != null)
            "window.dispatchEvent(new CustomEvent('zhuye:speech',{detail:" + JSONObject.quote(text) + "}))"
        else "window.dispatchEvent(new Event('zhuye:speechcancel'))"
        web.evaluateJavascript(script, null)
    }
    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionRequest?.let { request ->
            val allowed = request.resources.filter { resource ->
                val needed = if (resource == PermissionRequest.RESOURCE_VIDEO_CAPTURE) Manifest.permission.CAMERA else Manifest.permission.RECORD_AUDIO
                ContextCompat.checkSelfPermission(this, needed) == PackageManager.PERMISSION_GRANTED
            }.toTypedArray()
            if (allowed.isEmpty()) request.deny() else request.grant(allowed)
        }
        permissionRequest = null
        geoCallback?.invoke(geoOrigin, ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false)
        geoCallback = null
        pendingPhotoPicker?.let { chooser ->
            pendingPhotoPicker = null
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) attachCamera(chooser)
            runCatching { filePicker.launch(chooser) }.onFailure { pendingFile?.onReceiveValue(null); pendingFile=null; toast("未找到照片选择器") }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(0xFFFAF6E9.toInt()) }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom); insets
        }
        val bar = LinearLayout(this).apply { gravity = android.view.Gravity.CENTER_VERTICAL; setPadding(12, 0, 8, 0) }
        status = TextView(this).apply { text = "逐野"; textSize = 19f; setTextColor(0xFF655447.toInt()) }
        bar.addView(status, LinearLayout.LayoutParams(0, 48.dp(), 1f))
        fun button(label: String, onClick: () -> Unit) {
            bar.addView(Button(this).apply { text = label; textSize = 12f; minimumWidth = 0; setOnClickListener { onClick() } },
                LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.WRAP_CONTENT, 44.dp()))
        }
        button("选城") { navigate("/dev/journey/index.html?recommend=1") }
        button("◉") { navigate("/dev/journey/index.html?space=account") }
        button("更多") { menu() }
        root.addView(bar)
        progress = ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply { max = 100 }
        root.addView(progress,LinearLayout.LayoutParams(-1,3.dp()))
        web = WebView(this)
        root.addView(web,LinearLayout.LayoutParams(-1,0,1f))
        val tabs = LinearLayout(this).apply { gravity = android.view.Gravity.CENTER; setPadding(8.dp(), 4.dp(), 8.dp(), 4.dp()) }
        listOf("发现" to "/dev/index.html?bird=1", "旅行" to "/dev/journey/index.html", "足迹" to "/dev/journey/index.html?space=footprints").forEach { (label, path) ->
            tabs.addView(Button(this).apply {
                text = label
                textSize = 15f
                setTextColor(0xFF236354.toInt())
                setOnClickListener { navigate(path) }
            }, LinearLayout.LayoutParams(0, 52.dp(), 1f))
        }
        root.addView(tabs)
        setContentView(root)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            builtInZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            mediaPlaybackRequiresUserGesture = true
            setGeolocationEnabled(true)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        web.addJavascriptInterface(Bridge(), "ZhuyeAndroid")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val home = Uri.parse(base)
                if (uri.scheme == home.scheme && uri.host == home.host && uri.port == home.port) return false
                if (request.isForMainFrame && uri.scheme in listOf("https","http","geo")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                return true
            }
            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                if (url.startsWith(base + "/")) view.evaluateJavascript("""
                    (()=>{
                        document.body.classList.add('android-host');
                        if(!document.getElementById('zhuye-native-layout')){
                            const style=document.createElement('style');style.id='zhuye-native-layout';
                            style.textContent='body.android-host>header{display:none!important}body.android-host main#app{padding-bottom:20px}';document.head.append(style);
                        }
                    })()
                """.trimIndent(), null)
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) toast("页面暂时无法打开，可在更多中返回本机服务或刷新")
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, value: Int) {
                progress.progress=value; progress.visibility=if(value==100) View.GONE else View.VISIBLE
            }
            override fun onJsAlert(view: WebView,url: String,message: String,result: JsResult): Boolean {
                AlertDialog.Builder(this@WebActivity).setMessage(message).setPositiveButton("知道了") { _,_ -> result.confirm() }.setOnCancelListener { result.cancel() }.show()
                return true
            }
            override fun onJsConfirm(view: WebView,url: String,message: String,result: JsResult): Boolean {
                AlertDialog.Builder(this@WebActivity).setMessage(message).setPositiveButton("确认") { _,_ -> result.confirm() }.setNegativeButton("取消") { _,_ -> result.cancel() }.setOnCancelListener { result.cancel() }.show()
                return true
            }
            override fun onJsPrompt(view: WebView,url: String,message: String,defaultValue: String?,result: JsPromptResult): Boolean {
                val field=EditText(this@WebActivity).apply { setText(defaultValue.orEmpty()) }
                AlertDialog.Builder(this@WebActivity).setMessage(message).setView(field).setPositiveButton("确认"){_,_->result.confirm(field.text.toString())}
                    .setNegativeButton("取消"){_,_->result.cancel()}.setOnCancelListener{result.cancel()}.show()
                return true
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                pendingFile?.onReceiveValue(null); pendingFile=callback; capture=null
                val pick=Intent(Intent.ACTION_GET_CONTENT).apply {
                    type=if(params.acceptTypes.any{it.startsWith("image")}) "image/*" else "*/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.mode==FileChooserParams.MODE_OPEN_MULTIPLE)
                }
                val chooser=Intent.createChooser(pick,"选择照片或文件")
                if(pick.type=="image/*" && ContextCompat.checkSelfPermission(this@WebActivity,Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED) {
                    pendingPhotoPicker=chooser
                    permissions.launch(arrayOf(Manifest.permission.CAMERA))
                    return true
                }
                if(pick.type=="image/*" && ContextCompat.checkSelfPermission(this@WebActivity,Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) {
                    attachCamera(chooser)
                }
                runCatching { filePicker.launch(chooser) }.onFailure { callback.onReceiveValue(null); pendingFile=null; toast("未找到文件选择器") }
                return true
            }
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if(!origin.startsWith(base)) { callback.invoke(origin,false,false); return }
                geoCallback=callback; geoOrigin=origin
                permissions.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION))
            }
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if(!request.origin.toString().startsWith(base)) { request.deny(); return@runOnUiThread }
                    permissionRequest=request
                    permissions.launch(request.resources.mapNotNull {
                        when(it) { PermissionRequest.RESOURCE_VIDEO_CAPTURE->Manifest.permission.CAMERA; PermissionRequest.RESOURCE_AUDIO_CAPTURE->Manifest.permission.RECORD_AUDIO; else->null }
                    }.toTypedArray())
                }
            }
        }
        web.setDownloadListener { url, agent, disposition, mime, _ ->
            if(url.startsWith("https://") || url.startsWith(base+"/")) runCatching {
                val request=DownloadManager.Request(Uri.parse(url)).setTitle(URLUtil.guessFileName(url,disposition,mime))
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,URLUtil.guessFileName(url,disposition,mime))
                CookieManager.getInstance().getCookie(url)?.let{request.addRequestHeader("Cookie",it)}
                (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            }.onFailure{toast("下载失败，请重试")}
        }
        onBackPressedDispatcher.addCallback(this,object:OnBackPressedCallback(true){
            override fun handleOnBackPressed(){ if(web.canGoBack()) web.goBack() else {isEnabled=false; onBackPressedDispatcher.onBackPressed()} }
        })
        status.text="正在展开地图…"
        Thread {
            runCatching { LegacyRuntime.start(applicationContext) }.onSuccess { address ->
                runOnUiThread {
                    if(isDestroyed)return@runOnUiThread
                    local=address
                    base=local
                    status.text="逐野"
                    val saved=savedInstanceState?.getString("webUrl")
                    val notificationTrip = intent.getStringExtra("tripId")?.takeIf { Regex("[a-f0-9]{32}").matches(it) }
                    val invitation = TravelInvitation.path(intent.data)
                    web.loadUrl(if(invitation!=null) base+invitation else if(notificationTrip!=null) "$base/dev/journey/index.html?trip=$notificationTrip" else if(saved!=null && saved.startsWith(base+"/")) saved else "$base/dev/journey/index.html?launch=1")
                }
            }.onFailure { error ->
                android.util.Log.e("Zhuye","Local service failed",error)
                runOnUiThread { status.text="启动未完成"; AlertDialog.Builder(this).setMessage("本机服务启动失败，已有记录保留。\n"+error.message).setPositiveButton("重试"){_,_->recreate()}.show() }
            }
        }.start()
    }
    private fun attachCamera(chooser: Intent) {
        val folder=File(cacheDir,"capture").apply{mkdirs()}
        capture=FileProvider.getUriForFile(this,"cn.zhuyetrip.app.files",File(folder,"photo-${System.currentTimeMillis()}.jpg"))
        val camera=Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(android.provider.MediaStore.EXTRA_OUTPUT,capture)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS,arrayOf(camera))
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        TravelInvitation.path(intent.data)?.let { navigate(it); return }
        intent.getStringExtra("tripId")?.takeIf { Regex("[a-f0-9]{32}").matches(it) }?.let {
            navigate("/dev/journey/index.html?trip=$it")
        }
    }
    private fun navigate(path:String){if(base.isNotEmpty())web.loadUrl(base+path)}
    private fun menu(){
        AlertDialog.Builder(this).setTitle("逐野").setItems(arrayOf("网页版功能目录","0.1 本机旧草稿","刷新当前页面","照片与语音权限","连接共同服务","旅行书架","关于本版本","本机审核设置","102目的地原始资料","设备联调")){_,which->
            when(which){
                0->pageDirectory()
                1->startActivity(Intent(this,MainActivity::class.java))
                2->web.reload()
                3->permissions.launch(arrayOf(Manifest.permission.CAMERA,Manifest.permission.RECORD_AUDIO))
                4->serviceDialog()
                5->{base=local;navigate("/dev/journey/index.html")}
                6->AlertDialog.Builder(this).setMessage("0.7.2 · 旅行规划、随行手册、地图相册与同行协商。\n\n默认运行本机独立服务，账号和记录在本机。跨设备同行只上传主动共享的计划，个人照片与随笔留在本机。语言模型与道路查询需在服务端配置。铁路车次为历史参考，底图瓦片需要联网。\n\n卸载或清除数据会删除记录。").setPositiveButton("知道了",null).show()
                7->{
                    if(base!=local)toast("共同服务的审核权限由该服务管理员提供")
                    else {
                        val key=runCatching{File(filesDir,"local-review-key.txt").readText()}.getOrNull()
                        if(key==null)toast("服务尚未准备好")
                        else AlertDialog.Builder(this).setTitle("本机审核密钥").setMessage("仅管理这台手机上的投稿。在网页「我的」审核工作台中使用，勿分享给他人。\n\n"+key)
                            .setPositiveButton("复制"){_,_->(getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("逐野本机审核",key))}
                            .setNegativeButton("关闭",null).show()
                    }
                }
                8->web.loadUrl(local+"/android/library")
                9->AlertDialog.Builder(this).setTitle("设备联调").setMessage("仅在使用自己的电脑测试时开启。已授权的电脑可以查看本应用网页内容。重启应用后请重新确认。")
                    .setPositiveButton("开启"){_,_->WebView.setWebContentsDebuggingEnabled(true);toast("已开启本次设备联调")}
                    .setNegativeButton("关闭"){_,_->WebView.setWebContentsDebuggingEnabled(false);toast("设备联调已关闭")}.show()
            }
        }.show()
    }
    private fun serviceDialog(){
        val input=EditText(this).apply{hint="https://你的逐野服务地址";setText(getPreferences(MODE_PRIVATE).getString("remote-service","") ?: "")}
        AlertDialog.Builder(this).setTitle("连接共同服务").setMessage("填写同行服务的 HTTPS 地址，再登录同行账号。只共享你选择的计划；照片、随笔和私人回忆留在本机。")
            .setView(input).setPositiveButton("连接"){_,_->
                val value=input.text.toString().trim().trimEnd('/')
                val uri=Uri.parse(value)
                if(uri.scheme!="https" || uri.host.isNullOrEmpty() || uri.userInfo!=null || !uri.path.isNullOrEmpty() || uri.query!=null || uri.fragment!=null) toast("请填写 HTTPS 服务根地址")
                else{base=local;navigate("/dev/journey/index.html?space=groups&service="+Uri.encode(value))}
            }.setNegativeButton("取消",null).show()
    }
    private fun pageDirectory(){
        val groups=org.json.JSONArray(assets.open("legacy/dev/bird/pages.json").bufferedReader().use{it.readText()})
        val pages=mutableListOf<Pair<String,String>>()
        for(i in 0 until groups.length()){
            val nodes=groups.getJSONObject(i).getJSONArray("nodes")
            for(j in 0 until nodes.length()){
                val node=nodes.getJSONArray(j)
                pages.add(node.getString(0) to node.getString(1))
            }
        }
        AlertDialog.Builder(this).setTitle("网页版全部功能").setItems(pages.map{it.second}.toTypedArray()){_,index->navigate("/#"+pages[index].first)}.show()
    }
    inner class Bridge {
        @JavascriptInterface fun scheduleReminders(value: String) {
            runCatching { TravelNotifications.schedule(applicationContext, value) }.onFailure { runOnUiThread { toast("提醒未能更新，请重试") } }
        }
        @JavascriptInterface fun requestNotifications() { runOnUiThread {
            if (android.os.Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this@WebActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } }
        @JavascriptInterface fun printPage(){runOnUiThread{(getSystemService(PRINT_SERVICE) as PrintManager).print("逐野旅行计划",web.createPrintDocumentAdapter("逐野旅行计划"),null)}}
        @JavascriptInterface fun shareImage(encoded:String,text:String){
            if(encoded.length>12_000_000)return
            val bytes=runCatching{Base64.decode(encoded,Base64.DEFAULT)}.getOrNull()?:return
            val bounds=android.graphics.BitmapFactory.Options().apply{inJustDecodeBounds=true}
            android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
            if(bounds.outMimeType!="image/jpeg"||bounds.outWidth<=0||bounds.outHeight<=0)return
            runOnUiThread{runCatching{
                val directory=File(cacheDir,"capture").apply{mkdirs()}
                directory.listFiles()?.filter{it.name.startsWith("share-")&&System.currentTimeMillis()-it.lastModified()>86_400_000}?.forEach{it.delete()}
                val file=File.createTempFile("share-",".jpg",directory).apply{writeBytes(bytes)}
                val uri=FileProvider.getUriForFile(this@WebActivity,"$packageName.files",file)
                val intent=Intent(Intent.ACTION_SEND).apply{type="image/jpeg";putExtra(Intent.EXTRA_STREAM,uri);putExtra(Intent.EXTRA_TEXT,text.take(500));clipData=android.content.ClipData.newUri(contentResolver,"逐野旅行照片",uri);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)}
                startActivity(Intent.createChooser(intent,"分享旅行"))
            }.onFailure{toast("暂时无法分享，可以先保存图片")}}
        }
        @JavascriptInterface fun saveGallery(encoded:String){
            if(android.os.Build.VERSION.SDK_INT<29){save("逐野旅行.jpg","image/jpeg",encoded);return}
            if(encoded.length>12_000_000)return
            val bytes=runCatching{Base64.decode(encoded,Base64.DEFAULT)}.getOrNull()?:return
            val bounds=android.graphics.BitmapFactory.Options().apply{inJustDecodeBounds=true}
            android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
            if(bounds.outMimeType!="image/jpeg"||bounds.outWidth<=0||bounds.outHeight<=0)return
            var target:Uri?=null
            runCatching{
                val values=android.content.ContentValues().apply{put(android.provider.MediaStore.Images.Media.DISPLAY_NAME,"逐野-${System.currentTimeMillis()}.jpg");put(android.provider.MediaStore.Images.Media.MIME_TYPE,"image/jpeg");put(android.provider.MediaStore.Images.Media.RELATIVE_PATH,"Pictures/Zhuye");put(android.provider.MediaStore.Images.Media.IS_PENDING,1)}
                target=contentResolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values)?:error("图片未保存")
                contentResolver.openOutputStream(target!!)?.use{it.write(bytes)}?:error("图片未保存")
                contentResolver.update(target!!,android.content.ContentValues().apply{put(android.provider.MediaStore.Images.Media.IS_PENDING,0)},null,null)
            }.onSuccess{runOnUiThread{toast("已保存至相册")}}.onFailure{target?.let{contentResolver.delete(it,null,null)};runOnUiThread{toast("图片未保存，请重试")}}
        }
        @JavascriptInterface fun save(name:String,mime:String,encoded:String){
            if(encoded.length>45_000_000){runOnUiThread{toast("文件过大，请分批保存")};return}
            val bytes=runCatching{Base64.decode(encoded,Base64.DEFAULT)}.getOrNull()?:return
            runOnUiThread {
                if(pendingBytes!=null){toast("请先完成上一次保存");return@runOnUiThread}
                pendingBytes=bytes
                runCatching { savePicker.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).apply{addCategory(Intent.CATEGORY_OPENABLE);type=mime.takeIf{it.contains('/')}?:"application/octet-stream";putExtra(Intent.EXTRA_TITLE,name.replace(Regex("[/\\\\]"),"_").take(150))}) }
                    .onFailure { pendingBytes=null;toast("未找到文件保存器，请重试") }
            }
        }
        @JavascriptInterface fun speech(){runOnUiThread{runCatching{voice.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"zh-CN"))}.onFailure{web.evaluateJavascript("window.dispatchEvent(new Event('zhuye:speechcancel'))",null);toast("系统语音服务不可用，请直接输入")}}}
    }
    private fun toast(message:String){Toast.makeText(this,message,Toast.LENGTH_LONG).show()}
    private fun Int.dp()=(this*resources.displayMetrics.density).toInt()
    override fun onSaveInstanceState(outState:Bundle){outState.putString("webUrl",web.url);super.onSaveInstanceState(outState)}
    override fun onPause(){CookieManager.getInstance().flush();super.onPause()}
    override fun onDestroy(){pendingFile?.onReceiveValue(null);web.removeJavascriptInterface("ZhuyeAndroid");web.destroy();super.onDestroy()}
}
