# 当前继续入口 · 0.4

先读 [0.4实施记录.md](0.4实施记录.md)，该文档取代下方 0.1 历史状态。用户要求持续实现 226 题需求、暂时不要提问、产品页面不要解释性小字。网页负责地图和规划，手机突出当日随行。尚未完成全部需求，不得声称全量交付。

当前分支 `feature/zhuye-android-v0.1`。版本 `0.4.0` / versionCode `4`，安装包 `dist/Zhuye-0.4.0.apk`。签名继续使用原 `secrets/zhuye-internal-v1.jks`，不要删除或重建。安装包、数据库、私人照片、密钥与日志均不提交。

0.4 新增共享规划、草稿恢复和委托单、约束预览、分日手册、系统提醒、2–4 人协作、地图相册和私人书、拼图/授权文案/系统分享、选章分享游记、个人中心、知识后台及地图服务适配。原 35 页面、102 城、918 条历史铁路数据仍保留。实现与边界见最新实施记录。

网页版运行 `python scripts/run_web.py`，地址 `http://127.0.0.1:8898`。工程 `.env.local` 可设置服务端 `BIRD_` 配置；严禁把它打入 APK 或提交。个人数据与管理员密钥在忽略提交的 `runtime` 下。

Python 验证：`python -m unittest discover -s tests -p 'test_*.py'`；资料回归 `python scripts/test_legacy.py`；提醒规则 `node tests/reminders.cjs`。浏览器用 `scripts/test_legacy_browser.py` 运行 account、collaboration、planner、journey、memories、stories 及 legacy/mobile-web 测试。

Android 用 Android Studio 的 JDK 21 和现有 SDK。Windows 先核对 `subst`，`Z:` 映射工程后运行 `:app:testDebugUnitTest :app:lintDebug`，再执行 `scripts/package.ps1`。没有设备连接时不得标记真机通过。

后续重点：七城 140 项真实照片和票务核验、最新翻牌规则、严格时间匹配与体验时段编排、完整脚印预演、真实地图/天气服务、本机私人库与远端共同计划分离，以及真机和真实旅行验证。

以下保留旧交接作为历史记录。

---

# 0.1 历史交接
最新方向先读《网页规划与手机随行分工.md》。用户实测手机地图难用，要求网页继续完善地图与行前规划、手机突出当日旅游。0.2网页迁移是中间实现，勿继续以整套网页塞入手机作为最终体验。完整旧版网页可运行 python scripts/run_web.py；默认仅监听本机8898，运行数据位于忽略提交的runtime目录。

仓库 https://github.com/alkahara/beijing-escape-plan
分支 feature/zhuye-android-v0.1
工程 mobile-android
仓库在当前逐野工作区的 zhuyetrip 子目录，使用 sparse checkout 只展开 mobile-android，旧项目文件仍保留在 Git 历史。

用户已授权实现第一个可安装 Android 版本、预留小程序接口、创建并推送 Git 分支。小飞鸟作为图标。优先 Android 全流程，算法、问卷和 AI 后续优化。需在设备安装验证，不可把单元测试写成真机通过。

## 下一窗口开场可直接粘贴
请在 zhuyetrip/mobile-android 继续逐野 Android 开发。先读 docs/HANDOFF.md、总体设计、详细设计和测试记录，再查看 Git 状态。基于 feature/zhuye-android-v0.1 继续，保留本机签名和草稿。下一步验证手机安装与断线启动，再扩展天津单人旅行流程。小程序先按 contracts 的公开路线契约预留。不要把私人资料和密钥提交到公开仓库。

## 分窗口建议
总体设计、详细设计、编码、测试可以各自开新窗口，打开同一个工程，每次先读交接和测试记录。每个阶段完成后更新文档并提交。顺序工作，避免几个窗口同时修改同一分支。独立并行任务使用独立 worktree。

需求 V0.9.2 和路线图已复制到本目录，原件位于工程外的软创准备目录。下一步把最终验收编号逐步映射到测试，完整 P0 仍包含多人。0.1 是首装试用包，尚未覆盖完整比赛范围。

## 当前交付
首包 dist/Zhuye-0.1.0.apk 已生成，7,263,740字节，独立内部签名，v2/v3校验通过。
SHA256 为 0C5A9BF623D9392531DF733B8CC491A2E4D3E1FC2C00438790F48F24BD58514E。
安装包和 secrets 内的签名密钥仅本机保留，均被忽略提交。不要重建或删除已有密钥，后续覆盖安装用同一签名。
五个 Robolectric 自动化测试通过，详见测试记录。实际手机未连接，设备验收尚未进行。
Windows 本机测试使用 Z 盘映射本工程。新窗口先运行 subst 核对映射，避免误用其他目录。
草稿仅本地保存，只有公开路线提供未来跨端复用。桌面小飞鸟和天津插画随包编译。

## 接着做什么
用户试用指出0.1遗漏旧版地图和资料。优先阅读本目录《旧版地图与数据迁移清单.md》，恢复真实铁路地图与102目的地资料、918条历史车次、评分和风土内容。七城为深度建设范围，基础浏览覆盖不应缩为七城。核实时间预算约束，不能将数值格式校验当作规划可行性验证。

连接用户手机，指定序列号运行 scripts/install.ps1，检查小飞鸟、关闭重开、拔线启动、草稿持久化。
第二包递增 versionCode，使用同一密钥，验证覆盖更新保留草稿。
再加入时间预算问卷、可编辑手册和节点进度。保持实际到访与计划分开。
