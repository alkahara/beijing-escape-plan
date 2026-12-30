package cn.zhuyetrip.app

import android.net.Uri

object TravelInvitation {
    fun path(uri: Uri?): String? = runCatching {
        require(uri != null && uri.scheme == "zhuye" && uri.host == "join")
        require(uri.path.isNullOrEmpty() && uri.fragment == null && uri.userInfo == null)
        require(uri.getQueryParameters("invite").size == 1 && uri.getQueryParameters("service").size == 1)
        val invite = requireNotNull(uri.getQueryParameter("invite"))
        require(Regex("[A-Za-z0-9_-]{16,100}").matches(invite))
        val service = requireNotNull(uri.getQueryParameter("service"))
        val remote = Uri.parse(service)
        require(remote.scheme == "https" && !remote.host.isNullOrEmpty() && remote.userInfo == null)
        require(remote.path.isNullOrEmpty() || remote.path == "/")
        require(remote.query == null && remote.fragment == null && service.length <= 2000)
        "/dev/journey/index.html?space=groups&invite=" + Uri.encode(invite) + "&service=" + Uri.encode(service.trimEnd('/'))
    }.getOrNull()
}
