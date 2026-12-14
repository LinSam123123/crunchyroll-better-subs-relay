# Better Subs 安卓测试版 2.2

[下载 BetterSubs-2.2.apk](https://github.com/LinSam123123/crunchyroll-better-subs-relay/releases/download/android-v2.2.0-beta/BetterSubs-2.2.apk)（Android 8.0 及以上，调试签名）。这是非官方独立 App，字幕只在本 App 的播放器里显示。在线播放需要较新的 Android System WebView 和具有相应观看权限的账号。

在线播放时轻点画面显示或收起控制条。中间按钮控制播放、暂停和前后跳 10 秒。拖动时间轴可预览时间，松手跳转。右上角「…」可切换到网站控件，点「×」返回。

播放器可见且设置面板收起时，横放手机自动全屏，转回竖屏退出。也可点四角图标手动全屏，系统返回键退出。本地视频也支持横屏全屏。全屏隐藏底栏和系统栏，按原比例居中显示完整画面，超宽屏两侧会有黑边。完整模式内置 Relay 46 Beta。

## 完整模式（在线播放默认）

1. 在 App 内登录 Crunchyroll，打开一集，点底栏 **Better Subs**。点「选择字幕与配音」查看官方轨、学习模式、副字幕和管理菜单。用「字幕样式与偏好」调整对白、画面文字、自动翻译等选项。
2. 需要翻译时，在「翻译设置」勾选「启用翻译」，选原文、译文和服务，保存并授权。手机本地模式使用 ML Kit，首次需联网下载模型，点「准备本地翻译」，就绪后收起面板即可。自动原文默认准备英语，改语言需重新准备。也可选 DeepL 或兼容 Chat Completions、Responses 的中转。云端翻译、资料分析可能收费。
3. 回到「字幕」点「开始翻译」。可以使用分批或整集流式模式、续译、作品资料、术语、逐集分析和校对。通过导出菜单保存 SRT、CSV 或 JSON。
4. 「外部字幕」可配置 assrt、SubDL、Jimaku，分别使用对应的密钥。核对作品和集数，再选版本、预览、调整时间、加载。需要自动匹配下一集时明确开启合集跟随。
5. 通过「视频」切换完整模式与简洁模式，切换会重新加载网页。两个模式各自保存设置、凭据及翻译进度，完整模式需单独配置。浏览器插件的设置不会自动同步到手机。

## 简洁模式和本地视频

1. 打开 App，在内置网页登录 Crunchyroll 并播放一集。也可以通过底栏链接图标输入播放页地址，或打开本地视频。
2. 点底栏 **Better Subs**，选官方轨并点「加载」。有中文字幕可直接使用；需要翻译时选英语等原文轨。也可导入 UTF-8 的 ASS、SSA、SRT、VTT 文件（最多 8 MiB、30,000 条）。
3. 在「翻译设置」确认原文和译文。默认使用 ML Kit，首次点「开始翻译」时联网下载模型。也可选择兼容 Chat Completions 的 HTTPS 中转，填写地址、模型与 Key。中转收到选中字幕的文本和行号，可能收费。App 不内置 Key；保存的 Key 使用 Android Keystore 加密。
4. 收起面板观看。支持双语、译文、原文和关闭；翻译未完成的行先显示原文。按 ±100 ms 调延迟，点数值归零。点击预览行可跳转。导出 SRT 使用当前显示模式和延迟。
5. 暂停后可继续。切集后重新加载对应轨道；相同文本、时间轴、语言和引擎的已完成批次可从本机缓存恢复。清除翻译缓存会清掉所有集的进度。

## 范围

登录、受保护视频播放、字幕跨域读取取决于网站与设备。画面内嵌字幕无法隐藏。简洁模式的 ASS 以纯文本显示。完整模式打包了原插件的 ASS 渲染器、字体和回退逻辑。浏览器快捷键由触屏按钮替代。安卓真机、真实账号、模型下载、联网字幕站与实际付费接口尚未验证。

## 构建与验证

使用 JDK 21、Android SDK 36、Build Tools 35.0.0 和 Node.js 24。请检出 `android-v2.2.0-beta` 标签的完整仓库，保留同级目录 `../extension`（2.7.0.46）；Gradle 自动运行 `bundle.mjs` 打包。设置 `ANDROID_HOME` 后在此目录运行：

```powershell
.\gradlew.bat assembleDebug lintDebug
node --test tests/playback.test.mjs
```

产物为 `app/build/outputs/apk/debug/app-debug.apk`。`tests/mobile.pw.js` 用于 Playwright CLI 联调；将 `app/src/main/assets` 作为本地 HTTP 根目录，通过 `127.0.0.1:18971/index.html` 打开，在父目录执行 `playwright-cli run-code --filename=better-subs-android/tests/mobile.pw.js`。模拟播放器和安卓服务，验证设置页、选轨、作品资料、Jimaku 搜索、本地与流式双语显示，不访问真实账号或收费接口。

`app/src/main/assets/vendor` 和打包生成的 `extension` 模块来自 Crunchyroll Better Subs Relay 2.7.0.46，保留 MIT 许可与来源声明。图标来自 Lucide 0.468.0，见 `app/src/main/assets/LICENSE`。渲染器和字体的许可、源码与替换方法见原插件 `extension/THIRD_PARTY_NOTICES.md`。替换原插件的 `extension/lib/octopus` 资源后重新构建 APK 即可。
