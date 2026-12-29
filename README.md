# 一键取图

免费实用的图片处理工具集合。一套代码，两种用法：

- **网页 / PWA**：`www/` 是纯静态站点，任何静态托管都能部署（GitHub Pages、Vercel、Netlify、Nginx）。手机浏览器打开后可「添加到主屏幕」。
- **Android APK**：用 [Capacitor](https://capacitorjs.com/) 打包，GitHub Actions 每次推送自动构建。

所有图片都在本机 Canvas 处理，不上传服务器；处理结果 24 小时后自动清除。

## 下载 APK

- 最新构建：仓库的 **Releases → 最新构建（latest）**，下载 `yijian-qutu.apk` 直接安装。
- 打 tag（如 `v1.0.1`）会生成正式版本 Release。
- 每次构建的 APK 也在 **Actions → Build Android APK → Artifacts** 里。

> 这是 debug 签名的安装包，可直接安装。上架应用商店需换成自己的签名（见下文）。

## 在线使用

推送到 `main` 后自动部署到 GitHub Pages：`https://sincalaway.github.io/yijian-qutu/`
（首次需在仓库 Settings → Pages → Source 选择 **GitHub Actions**）

同时通过 Cloudflare Pages 的 Git 集成自动部署到 `https://yijian-qutu.pages.dev`（构建命令 `SPLIT_MODEL=1 bash scripts/fetch-ai.sh`，输出目录 `www`）。Cloudflare 单文件上限 25MB，模型以 3 个分片托管，浏览器加载时拼接。

## 功能

| 模块 | 页面 | 说明 |
|---|---|---|
| 首页 | `#/` | Banner 轮播、快捷入口（粘贴链接🔥/视频取图/提取音频/提取文案/去字幕）、10 个工具卡片、更多小工具、添加到桌面 / 分享给好友（无广告） |
| 图片压缩 | `#/compress` | 压缩比例、尺寸比例滑块（默认 80%）、自定义尺寸、原图 / 预计信息 |
| 格式转换 | `#/convert` | JPG / PNG / WEBP / BMP 批量互转 |
| 智能去水印 | `#/watermark` | 普通（免费）/ 高级（限免）：涂抹去除、画笔大小、撤销、多轮去除 |
| 图片拼接 | `#/stitch` | 添加、删除、排序，横向（绿）/ 竖向（粉）拼接 |
| 图片裁剪 | `#/crop` | 圆形头像、批量改尺寸、智能尺寸裁剪（模糊垫底）、自定义切图、快速裁剪 |
| 图片增强 | `#/enhance` | 清晰度增强、2 倍放大、镜像翻转、超高清增强，按住对比原图 |
| 添加水印 | `#/add-watermark` | 超级横幅、隐形水印（可读取）、全屏水印、头像水印 |
| 图片去重 | `#/dedup` | 微调 + 像素扰动 + 重编码，MD5 全部改变 |
| 添加圆角 | `#/rounded` | 透明背景 PNG |
| 图片视频提取 | `#/extract` | 二级目录：粘贴链接🔥 / 相册视频导入 / 去字幕，添加到桌面、分享给好友 |
| 相册视频导入 | `#/video-import` | 视频取图、提取音频（本机解码导出 WAV）、提取文案（需服务端） |
| 视频去水印 / 去字幕 / 裁剪 | `#/video-tool?mode=watermark\|subtitle\|crop` | 框选区域，模糊 / 马赛克 / 邻近填充；裁剪画面；截取开始–结束时间段；导出 MP4 或 WEBM（含原声） |
| 视频取图 | `#/frame` | 截取当前帧、均匀抽 6/9/12/16 帧 |
| 粘贴链接 | `#/link` | 图片直链下载；网页链接解析 og:image 和页面图片（App 内不受跨域限制） |
| ROI 计算 | `#/roi` | ROI、投资回报率、保本 ROI、净利润、单笔成本 |
| 我的 | `#/mine` | 清除记录、分享、反馈、关于 |

需要服务端 AI 的功能（一键抠图、图片一键智能去水印、提取文案）已留好入口，在 `www/js/config.js` 配置 `API_BASE` 后接入。

## 本地开发

```bash
npm install
npm run dev            # 打开 http://localhost:5173
```

没有构建步骤，改完 `www/` 刷新即可。

## 本地打包 APK

需要 Node 20+、JDK 21、Android SDK（或 Android Studio）。

```bash
npm install
npx cap add android                       # 第一次
npx @capacitor/assets generate --android  # 生成图标和启动图（assets/）
npm run apk                               # 输出 android/app/build/outputs/apk/debug/app-debug.apk
```

正式签名：用 Android Studio 打开 `npx cap open android`，Build → Generate Signed APK；或在 `android/app/build.gradle` 配置 `signingConfigs` 后运行 `./gradlew assembleRelease`。

## 目录

```
www/                 网页源码（部署这个目录）
  index.html
  css/app.css
  js/app.js          路由、顶部导航、底部 Tab
  js/ui.js           弹窗、提示、选文件
  js/img.js          Canvas 导出 JPG/PNG/WEBP/BMP
  js/platform.js     网页下载 / App 内分享保存、返回键、安装到桌面
  js/store.js        处理记录与 24 小时清除
  js/inpaint.js      涂抹去水印算法
  js/filters.js      锐化、色彩、隐形水印
  js/pages/*.js      各页面
assets/              App 图标、启动图源文件；favicon-1024.png 为网站图标源图
scripts/make-icons.py  由 assets/icon-only.png 生成 www/favicon.ico 与 www/icons/*（网站图标）
capacitor.config.json
.github/workflows/   android.yml（出 APK）、pages.yml（部署网页）
```

## 保存图片

- 网页：直接下载；手机浏览器支持时调起系统分享面板。
- App：调起系统分享面板，选「保存到相册 / 文件」或发给好友。

## AI 去水印（LaMa，本机运行）

普通 / 高级去水印默认用「AI 修复」：涂抹区域交给 LaMa 模型补全，复杂背景也不会糊；可切回「快速填充」（旧的边缘向内扩散算法）。

- 模型：`lama_512_int8.onnx`（62MB，权重 int8 量化，固定 512×512 输入），来自 [g-ronimo/lama](https://huggingface.co/g-ronimo/lama)；原始模型 [advimman/lama](https://github.com/advimman/lama)（Samsung Research）。均为 Apache-2.0。
- 运行时：onnxruntime-web 1.22.0（WASM），在 Web Worker 中推理，不卡界面。
- 做法：遮罩按连通区域拆块，大块再切成 ≤384px，每块取 512 左右的周边画面原分辨率送进模型，结果只按羽化后的遮罩贴回。
- APK 内置模型，离线可用；网页版首次使用下载一次（优先同站 `models/`，失败再走 Hugging Face），之后存进浏览器缓存。
- 模型和运行时不入库：本地运行 `npm run fetch:ai` 下载，CI 构建前会自动下载。

## 粘贴链接解析视频

`functions/` 是 Cloudflare Pages Functions：`/api/parse?url=` 解析分享链接，`/api/dl?url=` 中转下载（只放行白名单 CDN）。
内置解析覆盖抖音、快手、小红书、B站、X、Instagram、Facebook、YouTube、TikTok，其中小红书/Instagram 的取数方式参考了 [ALLParse](https://github.com/hey-yx/ALLParse)（Apache-2.0）。

部分平台会拦截 Cloudflare 机房 IP（B站 412、小红书只对国内网络返回笔记、Instagram/TikTok 按 IP 限流）。
可以在自己的服务器（国内或干净的海外 IP）上用 Docker 部署 ALLParse，然后在 Cloudflare Pages → 设置 → 环境变量里配置：

| 变量 | 说明 |
|---|---|
| `ALLPARSE_BASE` | ALLParse 地址，如 `https://parse.example.com` |
| `ALLPARSE_KEY` | ALLParse 管理台里创建的 API Key（`parse:read`，需要中转下载再加 `media:proxy`） |
| `IG_DOC_ID` | 可选，Instagram GraphQL doc_id 轮换后覆盖 |

内置解析失败时会自动交给 ALLParse；它返回的 `/media` 中转链接也会被 `/api/dl` 放行。
