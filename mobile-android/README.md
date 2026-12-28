# 逐野 Android
原生 Android 首次试用工程。应用标识 cn.zhuyetrip.app，版本 0.1.0，最低 Android 8.0。

从天津开始，浏览六个地点，选择本次心动，填写出发日期和每人预算，保存、修改及删除本机旅行草稿。首页七城是铁路连接示意图。历史参考车程出自原项目 2026-11-22 的记录，非实时信息。

小飞鸟由原项目 bird.svg 转为 Android 矢量资源。天津封面为代码绘制的原创矢量插画。

## 构建
安装 JDK 21 和 Android SDK 36，设置 JAVA_HOME、ANDROID_HOME。首次构建需要联网下载依赖。

    ./gradlew :app:assembleDebug :app:testDebugUnitTest

Windows 使用 gradlew.bat。产物位于 app/build/outputs/apk/debug/app-debug.apk。测试报告位于 app/build/reports/tests/testDebugUnitTest/index.html。

## 安装
本机已生成独立内部签名的 dist/Zhuye-0.1.0.apk，约7 MB。在工程目录运行 scripts/install.ps1 -Serial 目标序列号可安装该包。以后保持使用该独立签名，避免用Debug包覆盖。

手机开启 USB 调试、连接数据线并授权本机，在电脑运行 adb devices -l 核对设备。指定设备后执行 adb -s SERIAL install APK_PATH。后续同签名版本使用 install -r，升级前保留测试数据核验。

重新打包运行 scripts/package.ps1。签名与密码位于本地 secrets，不进入仓库。重新克隆工程后应自行准备试用签名，对已安装版本升级需保留原签名。

当前完整功能尚未接入。首包没有登录、AI、实时交通、照片、随行、多人或小程序，足迹页已明确标示后续开放。本机草稿卸载或清除数据会丢失，不依赖服务端。试用版可保存本地草稿，未来接入账号时按原需求做数据归属确认。

公开路线样例与小程序契约见 contracts。实际运行时使用 AssetRouteRepository，后续可通过 PublicRouteRepository 替换。无网络权限，首包不会上传用户数据。

继续开发先读 docs/HANDOFF.md。
