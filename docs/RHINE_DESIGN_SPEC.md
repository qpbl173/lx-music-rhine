# RhineLabUI 设计规范与移植指南（RHINE_DESIGN_SPEC）

> 来源：只读参考库 `RhineLabUI`（`main` 分支快照，`package.json` v0.1.0，`DESIGN.md` / `verification/*.md` / `src/*.ts|css` / `public/*`）。
> 目标宿主：`lx-music-desktop` v2.12.7（Electron 43 + Vue 3 + Webpack 5）。
> 本文所有数值均摘自参考库源码，标注了出处文件；「建议」段落是本项目为适配 LX 做出的取舍，不是 RhineLabUI 原文。

---

## 1. 设计语言总览

「莱茵生命终端 / Analysis OS」= 工业研究档案终端：亮色像**暖灰纸面 + 墨色印刷**，暗色像**烟灰观测台 + 暖白字**；玻璃档案盒有磨砂（Frosted）与清晰（Clear）两态；所有信息以 1px 细线、刻度、等宽数字、全大写英文标签组织；交互以「成对反向」为主（解密线与磨砂前沿一明一暗、一进一出），强调可中断、可接续、不抖动。

与原版 LX 的差异：原版偏「个人音乐播放器 / 圆角卡片 / 彩色主题」，Rhine 是「零圆角 / 单色 + 单一琥珀点缀 / 大量 1px 线 / 档案编号」的终端。**保持 LX 原有功能与信息架构不变，只替换视觉层与动效层。**

---

## 2. 配色 Token（亮 / 暗）

源码：`src/theme-ui.ts`（`palette` 双列）、`src/theme.css`（`data-dark-surface` 下的 3D/环境变量）、`src/theme-material.ts`（暗色材质表面）、`src/archive-lighting.ts`（场景光照）。

### 2.1 UI 语义色（连续插值，`paintTheme(amount)` 0 亮 → 1 暗）

| Token | 亮色 | 暗色 | 用途 |
|---|---|---|---|
| `--theme-ink` | `#080a08` | `#e0e3dc` | 正文、标题、选中反色块的底色 |
| `--theme-muted` | `#77756d` | `#a6b0b1` | 次要文字、说明、计数「/ 总数」 |
| `--theme-line` | `#aaa59a` | `#536166` | 1px 边框、分割线、刻度默认色 |
| `--theme-paper` | `#eae5e1` | `#11181b` | 页面底色、卡片底色 |
| `--theme-panel` | `#edebe4` | `#202a2f` | 弹窗/设置面板底 |
| `--theme-field` | `#e7e3d9` | `#2a363b` | 输入框/次级块底 |
| `--theme-accent` | `#9b7247` | `#c5a16b` | 悬停、焦点、强调索引（暖棕/琥珀） |

派生约定：
- 同时输出 `--theme-{name}`（`rgb(r, g, b)`）与 `--theme-{name}-rgb`（`r, g, b`），便于 `rgba(var(--theme-line-rgb), .4)`。
- 选中态 = **反色实心块**：`background: var(--theme-ink); color: var(--theme-paper)`（亮色下即黑底纸白字，暗色下即暖白底深字）。悬停态 = `color: var(--theme-accent)` 或极浅的 accent 背景（亮色 `#e4d5c1` 量级）。
- 可用辅助色（少量）：授权/警示橙 `#ed821b`、暖铜 `#bb8850`、hover 刻度色 `#a27849`、启动白场径向 `#e7e7e1 → #e3e1dc → #e4dfdb`。
- 亮色正文对比度：ink/paper ≈ 15:1；muted/paper ≈ 4.0:1（仅用于次要标签，不用于长正文）。

### 2.2 3D 场景环境（与 UI 主题联动）

| 项 | 亮色 | 暗色 |
|---|---|---|
| 背景 `scene.background` | `#eae5e1` | `#11181b` |
| 地面 `archive-floor` | 亮色基线 | `#192125` |
| 雾色 | 亮色基线 | `#263136` |
| `scene.environmentIntensity` | 0.48（精修 0.52） | 亮色值 × 0.32 |
| `renderer.toneMappingExposure` | 1.05（精修 1.0） | 0.98 |
| 灯光强度 | 基线 | 基线 × 0.65（即整体 ×(1−0.35)） |
| 雾区间（预览阵列） | 22 → 47 | +1 → +16 |
| 雾区间（详情卡） | −1 → +12 | +5 → +25 |
| 雾区间（360 查看器） | 13.5 → 26.5 | 随 `themeEnvironment` 插值 |

亮色光源基线：半球光 `#fffaf5 / #b4a18c` 0.65；主光 `#fff7ed` 1.4 @ (−6, 14, −5)；补光 `#ffffff` 0.6 @ (7, 8, −10)。（`archive-lighting.ts`）

暗色材质表面色（`theme-material.ts`）：`Frosted_Polymer #626b70`、`Ivory_Edges #687277`、`Optical_Diffuser #192226`、`Titanium_Fasteners #b1b9bb`、`Index_Inlay #c6a36b`、`Printed_Label #303a3e`、`Subsurface_Optics #939e9f`、`Optical_Edges #bbc3bc`、`Carbon_Ink #b6bdb8`、`Printed_Canvas` 深底 `rgb(0.023,0.032,0.037)` 配暖白字 `rgb(0.78,0.78,0.71)`、橙色件 `#bb8850`、其余 `#969f9f`。`Index_Inlay` 在「次级索引」时压暗到 `rgb(0.030,0.042,0.048)`。

### 2.3 建议的 LX 侧 Token 落地（`src/renderer/rhine/tokens/rhine.css`）

```css
html[data-rhine='light'] {
  --rhine-ink: #080a08; --rhine-muted: #77756d; --rhine-line: #aaa59a;
  --rhine-paper: #eae5e1; --rhine-panel: #edebe4; --rhine-field: #e7e3d9; --rhine-accent: #9b7247;
  --rhine-selection-bg: var(--rhine-ink); --rhine-selection-fg: var(--rhine-paper);
}
html[data-rhine='dark'] {
  --rhine-ink: #e0e3dc; --rhine-muted: #a6b0b1; --rhine-line: #536166;
  --rhine-paper: #11181b; --rhine-panel: #202a2f; --rhine-field: #2a363b; --rhine-accent: #c5a16b;
}
```
- `data-rhine` 由 `rhine/theme.ts` 根据「用户选择 + 系统深色 + 原 LX 主题 isDark」决定，不改写任何 `--color-*`。
- 映射层（`rhine/overrides.less`）只在 `html[data-rhine]` 下把既有组件用到的 `--color-*`（如 `--color-main-background`、`--color-font`、`--color-border`、`--color-primary`）重指向 `--rhine-*`，并在「Rhine 皮肤」关闭时整体失效。
- 尺寸 Token（必须用 CSS 变量，避免 `postcss-pxtorem` 二次换算）：`--rhine-hairline: 1px`、`--rhine-aside-w: 64px`、`--rhine-toolbar-h: 60px`、`--rhine-player-h: 64px`、`--rhine-tick-w: 2px`、`--rhine-tick-h: 12px`、`--rhine-tick-h-active: 33px`、`--rhine-radius: 0`。

### 2.4 主题过渡（Theme Wave）

`src/theme-motion.ts`：切换亮/暗时不是全局瞬切，而是从当前选中卡片出发**逐张插值**：
- 行延迟 34 ms、列/通道延迟 110 ms，总延迟封顶 600 ms；
- 单卡颜色过渡 580 ms，背景/环境 850 ms，缓动 `smoothstep`（`t*t*t*(10+t*(-15+6*t))`）；
- 快速反向切换时每张卡从「上一帧实际颜色」继续插值，不回跳；`prefers-reduced-motion` 下直接到目标。
- **LX 建议**：简化为 CSS `transition` 的错峰延迟（`--rhine-wave-delay: calc(var(--row-delay) * n)`）覆盖侧栏/列表行/工具栏，总时长 ≤ 0.9s；列表行数多时只对首屏可见行生效，避免给虚拟列表每行挂过渡。

---

## 3. 字体：MiSans 按需加载方案

### 3.1 参考库现状

- 字体包：`public/fonts/misans-webfont-4.3.1/`（小米 MiSans Webfont 4.3.1，font 4.003），**4 个字重：300 Light / 400 Regular / 600 DemiBold / 700 Bold**，每个字重约 189 个 `woff2` 分片（每片 1.6 KB – 100+ KB），合计 **约 24.5 MB**；随附 `NOTICE.txt`、`MiSans-license.pdf`（小米免费商用许可，须保留署名与许可文件）。
- `src/fonts.css`（约 573.7 KB）由脚本 `scripts/prepare-webfonts.mjs` / `vendor-fonts.mjs` 生成：为每个分片声明 `@font-face { font-family: MiSans; font-weight: N; font-display: swap; src: url(...); unicode-range: U+xxxx-xxxx,... }`。浏览器只下载「页面实际出现字符」命中的分片——`DESIGN.md` 实测整页首屏约 415 KiB（非 24.5 MB）。启动字幕用 `document.fonts.load('700 20px MiSans')` 等按需预载关键字重。
- 字重使用：品牌标题 750（`font-weight: 750`，映射到 700 分片加合成加粗）、正文 400、标签 600、轻量数字 300。
- 回退栈：`MiSans, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`；等宽数字用 `font-variant-numeric: tabular-nums`（滚动数字/计数/时间必须开启）。

### 3.2 移植到 LX 的方案（推荐 A，备选 B）

| 方案 | 做法 | 优点 | 风险 |
|---|---|---|---|
| **A. 静态目录 + 独立 CSS（推荐）** | 只拷贝 `misans-webfont-4.3.1/{300,400,600,700}` 与生成的 `rhine-fonts.css` 到 `src/renderer/rhine/fonts/`（或 `src/static/rhine/fonts/`）；`src/renderer/rhine/fonts/index.ts` `import './rhine-fonts.css'`；CSS 内 `url('./misans-webfont-4.3.1/400/xxx.woff2')` 由 webpack 处理 | 与参考库一致，改动最小；`unicode-range` 天然按需 | 必须处理 webpack 对小分片的 base64 内联（见下）；fonts.css 573KB 会进入 renderer.css（gzip 后约 60–80KB） |
| B. 放到 `src/static/rhine/fonts` + 拷贝 CSS | 用 `CopyWebpackPlugin` 原样拷到 `dist/static/rhine/fonts`，CSS 用绝对/相对静态路径引用 | 不经过 webpack 模块图，无内联问题 | dev server **未挂载 `src/static`**（见 LX_UI_MAP §1），需要改 devServer 或 dev 期间走 A |

**必须处理的构建细节：**
1. **禁止 base64 内联字体分片**：现有 `webpack.config.base.js` 的字体规则是 `type: 'asset', parser: { dataUrlCondition: { maxSize: 10000 } }` → 1.6 KB–10 KB 的小分片会被内联进 CSS，导致 CSS 体积暴涨、且失去独立缓存。给 `src/renderer/rhine/fonts/**` 加一条 `test: /\.woff2?$/`、`type: 'asset/resource'`、`generator: { filename: 'rhine-fonts/[name]-[hash:8][ext]' }` 的规则（或把全局字体规则的 `maxSize` 降到 0）。
2. **生产环境 `publicPath: ''` + `file://`**：`asset/resource` 输出相对 URL `rhine-fonts/...`，相对 `dist/index.html` 可解析；路径含中文（`D:\综合\...`）由主进程 `encodePath` 处理，字体 URL 由 Chromium 按已编码的文档 URL 解析，无额外处理。
3. **字体分片命名含哈希**：建议保持原文件名（`MiSans-400-xx.woff2`）并在 webpack `filename` 中加 `[contenthash:8]` 以便长期缓存；不要用 `[name]` 单独（不同字重目录可能同名冲突）。
4. **体积控制**：
   - Phase 2 只启用 **400 + 600**（正文/标签）或 **400 + 700**（正文/标题），约 12 MB 静态文件；300/700 按视觉验收后追加。
   - 不使用整包 `preload`；只在启动字幕/主壳层首屏需要数字滚动时 `document.fonts.load()` 预取对应子集。
   - `fonts.css` 不应 `@import` 进全局 `index.less`（会走 Less 编译管线），而是单独 JS `import`，保持 CSS Modules 之外的全局 `@font-face` 作用域。
5. **覆盖 LX 字体变量**：仅当 Rhine 开启时设置 `--font-family: MiSans, 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif`（原 `appSetting['common.fontFamily']` 保留不动，关闭 Rhine 即恢复）。
6. **许可**：在「设置 → 关于」或 Rhine 设置面板放 `MiSans 字体许可（小米）` 链接与 `NOTICE.txt` 内容；字体文件随仓库分发需保留 `MiSans-license.pdf`。

---

## 4. HUD 边框 / 刻度 / 编号 排版规范

源码：`src/style.css`（实测像素值）、`verification/THEME.md`、`src/workbench*`、`src/rolling-*`。

### 4.1 边框与分区
- **零圆角**（`border-radius: 0`），零投影（`box-shadow: none`）；层级只靠 1px 实线（`--rhine-line`）、反色块、留白区分。
- 卡片/面板：`border: 1px solid var(--theme-line)`；选中/激活态：1px 墨色边框 + 2px 实心竖条或反色标题条，不做发光/渐变描边。
- 区块间用 `border-top: 1px solid` 或整宽 1px 分隔线（`opacity: .5–1` 的 line 色）；面板内边距按 8/12/16/24 的 4 倍数网格。
- 弹窗/浮层：`--rhine-panel` 不透明底 + 1px 边框 + 顶部 1px 标题栏；玻璃感（`backdrop-filter: blur`）仅用于 3D 舞台上的少量 HUD 浮层与播放详情背景，**不用于列表行与右键菜单**（性能与定位风险）。
- 画质/性能敏感区域禁止 `filter: blur`、`backdrop-filter` 大面积使用；RhineLabUI 的 `ScreenFinish`（SVG `feTurbulence` 颗粒 + 色散 + 暗角全屏滤镜）**不移植**到 LX 主壳层（整页 SVG filter 会重绘全屏，直接破坏虚拟滚动帧率）；最多作为「播放详情 / 3D 舞台」的独立开关特效。

### 4.2 刻度（file-ticks / 页签刻度 / 播放进度刻度）
- 刻度单元：`width: 14px; height: 40px` 点击热区；伪元素 `width: 2px`，默认 `height: 12px; top: 14px; background: #aaa59a`（暗色用 `--rhine-line`）。
- 选中：`height: 33px; top: 3px; background: var(--rhine-ink)`；悬停：`height: 24px; top: 8px; background: #a27849`（亮）/ `var(--rhine-accent)`（暗）；`transition: height .4s, background .4s, top .4s`。
- 刻度之间 `gap: 12px`，水平排列；垂直方向可旋转 90° 复用为侧栏分段指示。
- 音频进度条/音量条：1px 轨道线 + 2px 已播放实线 + 40×14 的拖拽把手（2×14 实心竖条，hover 变 accent），禁止圆形滑块。

### 4.3 编号与计数
- 编号格式：`X-001`（分类字母 + 三位前导零），列表项序号、队列序号、歌单编号统一；`font-variant-numeric: tabular-nums`。
- 计数排版：标签 `11px / letter-spacing 1.7px / uppercase / muted`；当前值 `58px / line-height 1.1 / weight 300–400 / ink`；分隔符 `/` `32px / weight 300 / #8f8a80`；总数 `22px / muted`；数字组 `display: flex; gap: 21px; align-items: baseline`。
- 品牌字（可用于侧栏/启动页）：主标 `44px / line-height 48px / weight 750 / letter-spacing 2.324px`；副标 `19px / 23px / 600 / letter-spacing .587px`；英文行 `35px / 40px`，`ANALYSIS` 逐字母定位宽 189px。
- 键帽（快捷键提示）：`11px`，`border: 1px solid var(--rhine-line)`，`min-width: 19px; height: 21px`，居中；不与 LX 既有热键冲突的才可展示（见 AGENTS.md 红线 6）。
- 文字排版：
  - 英文标签一律大写 + `letter-spacing: .08em–.15em`；中文副标小一号、`muted` 色，紧贴英文标签右侧或下方。
  - 正文 13–15px / 行高 1.5–1.6；标题 18–28px；说明文字 12–13px。
  - 对齐：左对齐为主，数字列右对齐；栏目编号/页脚信息固定在左下（参考 `left: 60px; bottom: 115px` 按 1080p 比例换算），署名/版本在右下。

### 4.4 滚动数字 / 滚动文字（可在 Phase 2 先做）
- 参考库使用 `@kitlangton/rolling-number`（MIT，0.4.1，`src/rolling-clock.ts` / `rolling-text`）：数字逐位滚轮、文本逐字符模糊滚动，参数 `duration 460ms`、CSS 变量 `--rn-blur: 0.35`、`--rn-edge-fade: 0.08em`（主编号），文本滚动模糊 0.2；快速输入接续当前运动不重启；`prefers-reduced-motion` 立即落定。
- LX 适配：编号/计数/时长/歌词时间可用；**列表内每行禁用**滚动数字（DOM 成本）；可自行实现轻量版（每字符一个 `span` + `transform: translateY` + `filter: blur()`，仅 2 个字符宽度）以省掉依赖；若引依赖，加入 `package.json` 并单独提交。

### 4.5 布局与响应式（参考）
- 参考库以 1920×1080 为设计基准，`scale = min(H/1080, W/1280)`（开场）；桌面模式按 `H/1080` 缩放并换算到逻辑坐标；`< 1100px` 或纵向为 compact/portrait。
- LX 主窗口固定尺寸档（`src/common/config.ts` `windowSizeList`）为 828×540（smaller）→ 920×600 → 1020×660（medium）→ 1114×718 → 1202×776 → 1385×896（oversized，另有更大档），由 `common.windowSizeId` 决定，且 `resizable:false`。**不能照搬 1920 基准**：Rhine 的桌面端尺寸直接用 LX 的 CSS 变量体系，把「刻度/边框/字号」做成可在 960–1600 宽度下自适应的值，不引入等比缩放 transform（会破坏拖拽区、虚拟列表与菜单定位）。
- 侧栏宽 64px（与 LX `--width-aside` 一致）；工具栏高 60px；播放条高 64px —— 均与现有 `variables.less` 数值一致，无需改布局。

---

## 5. 对角解密揭示动效参数

源码：`src/decryption.ts`、`src/glass-reveal.ts`、`src/document-decryption.ts`、`src/decryption.css`。

### 5.1 物理「解密线」（3D 卡片正面，参考时间轴取自 25 fps 原片）
- 路径：沿卡片正面唯一物理对角线运动，两端点（模型世界坐标，卡宽 5、高 3.7）：
  - 基线（`film=false`）：`(-1.6, 0.5) → (1.98, 3.24)`；影片变体：`(-1.775, 0.54) → (1.90, 3.158)`。
  - 卡片四角：`[[-1.88, 3.2], [2.14, 3.36], [-1.77, 0.36], [2.17, 0.65]]`。
- 原片时间（秒）：`34.12` 起；`34.24 → 36.04` 两端向中央延伸（GROW）；`36.04 → 37.72` 保持；`37.72 → 38.84` 向中央收束（RETRACT）；`38.84 → 39.56` 清晰前沿自上而下（REVEAL）。
- 标签关键帧：markers 淡入 `34.2→34.32`、淡出 `37.76→38.32`；label `34.32→34.68` / `37.68→37.92`；labelValue `35.64→36.2`。
- 插值：单调三次 Hermite（端点斜率 0，不过冲）。
- **交互详情页**：时间压缩 `INTERACTIVE_RATE = 1.5`（总长约 **3.63s**），在卡片抬起+镜头就位后启动；退出后清晰度 `clarity *= exp(-dt*9)` 衰减回磨砂（约 0.2s 回到 10%）；重进时从当前 clarity 接续，不重置。

### 5.2 磨砂 → 清晰（玻璃盖板 Shader）
- `glassRevealAtHeight(clarity, h)`：前沿自顶向底，带宽 feather = **0.12**（占卡高 24% 的 smoothstep 过渡）；`h` 为占卡高比例（0 底 → 1 顶）。
- `FROSTED_ROUGHNESS = 0.42` → `CLEAR_ROUGHNESS = 0.025`；LOD 限制：前沿过渡带投影高度不超过 1.6% 卡高；清晰态 `thickness → 0.018`、`transmission → 0.985`、`attenuationDistance → 8`。
- `glass-reveal.ts` 同时在 GLSL 与 JS（`glassRevealAtHeight`，供 `theme-material.ts` 在暗色下让磨砂盖板随前沿恢复清透）中实现同一函数——移植时保持两端一致。
- 外层 `Frosted_Polymer` 在暗色模式：`mix(rhineDarkSurface, vec3(0.92,0.96,0.97), glassRevealAtHeight(...))`；印刷标签在解密后仍保持深底暖白字。

### 5.3 DOM 文本解密（`DocumentDecryption`，可直接移植）
- 总时长 **0.95s**；每行一个覆盖窗（`::after` 不透明 `--theme-paper` 块）；行序延迟 `order / count * 0.22s`；单行在剩余 **0.78s** 窗口内覆盖块 `translateX(0 → 101%)` 揭开。
- 缓动 `easeInOutQuintish` 的变体：`t < 0.2` 时 `0.4*(t/0.2)^2`；否则 `1 - 0.6*((1-t)/0.8)^(16/3)` —— 快加速、猛离场、长减速、无回弹。
- 方向：默认从左向右；`data-decrypt-origin` 可改右侧/顶部/中部；容器需 `overflow: hidden` 或覆盖块超出隐藏；`prefers-reduced-motion` 下直接显示。

### 5.4 移植到 LX 的 2D 方案建议
1. **静态资源/列表**：不做逐项全屏解码，仅对「主标题、歌曲切换时的歌名/歌手、歌词当前行、弹窗标题」做 0.45–0.95s 的行级揭示（先标题后副标，行延迟 80–120ms）。
2. **对角扫描线**：用 CSS `clip-path` 或 `mask-image` 双斜线（`linear-gradient(135deg, ...)`）对封面/封套做“磨砂 → 清晰”的两段式：先两条线从两端向中间合拢（约 1.2s，对应 GROW），保持 0.4s，再从上到下揭开（0.6s，对应 REVEAL），总长控制在 2.2–2.6s；同时 `backdrop-filter: blur(12px) saturate(.8)` 递减到 0 模拟 roughness 0.42 → 0.025。仅作用于详情页封面/启动页，不作用于列表行。
3. **可中断**：动画用 `Animation` API 或 CSS transition + 当前进度计算，切歌/关闭时从当前值反向；`prefers-reduced-motion: reduce` 时 0ms。
4. **播放详情/切换歌曲** 可作为首次落点；`MusicList` 行内只做颜色/边框的 150ms 过渡。

---

## 6. 「档案概念 → 音乐概念」业务映射表

| Rhine 档案概念 | 参考库位置/组件 | LX 音乐对应界面/交互 | 映射落地建议 | 备注 |
|---|---|---|---|---|
| 五类档案列（工程研究/生命科学/机构档案/能量研究/特别项目） | 3D 阵列 5 列 + `.system-nav` | 侧栏 6 导航（搜索/歌单/排行榜/我的列表/下载/设置）或「歌单分类 Tag」 | 侧栏项用 `01–06` 编号 + 1px 分隔线；歌单分类页的 `TagList` 作为「档案列」；不新增列概念 | 不改变路由 |
| 40 份档案盒（5 列 × 8 行） | 3D 阵列 | 歌单列表 / 搜索结果 / 我的列表 | 2D 列表行 = 「档案条目」：左侧 `X-001` 编号、标题、副标（歌手/专辑）、右侧时长（等宽数字） | 保留虚拟滚动 |
| 档案编号 `X-001` | `.archive-counter` / `#selected-number` | 歌曲在列表中的序号 / 播放队列序号 | 列表首列显示三位编号（以列表内序号计算，而非数据库 ID） | 虚拟列表每行是纯文本，无额外查询 |
| 档案标题 / 副标 / 摘要文本 | `.brand` / 详情 header | 歌名 / 歌手 / 专辑 / 音质标签 | 标题 16–18px 600；副标 12px muted；音质用 1px 边框小标签（不用彩色 badge） | — |
| 详情页 / 查看器（360° 拆解） | 详情 + `model-viewer.ts` | 播放详情页（PlayDetail） | Phase 3：详情页中央改为 3D 封套（GLB）+ HUD 信息层；2D 降级时显示原封面图 + 同样 HUD 排版 | 受 R0 `webgl:false` 制约 |
| 解密过程（对角线 + 清晰前沿） | `decryption.ts` / `glass-reveal.ts` | 进入播放详情、切歌、首次展开歌词 | 封面/歌词“解封”揭示（2D 版见 §5.4）；切歌也可触发 0.45s 行级文本揭示 | 不用于列表滚动 |
| 卡片选中/检视 | 卡片抬起、`settlingWave`、`INSPECTION_LIFT` | 列表行选中 / 当前播放行 | 当前播放行：左侧 2px 实心竖条 + 反色标题 + 小刻度；悬停：accent 色文字 | 只改颜色不改行高 |
| 收藏（书签） | 详情栏「收藏」 | 喜欢/收藏（播放条与列表按钮） | 保留原按钮位置与事件，只换图标与态色（选中=ink 实心） | 图标需另绘 HUD 风 SVG |
| 导出（导出 txt） | 详情栏「导出」 | 歌单导出 / 歌词复制 / 备份 | 保留既有导出弹窗与功能，只换弹窗皮肤 | 不改 IPC |
| 检索 `/`（快速搜索） | `.search-input` | 顶部 SearchInput | 焦点态 1px 墨色下划线 + 光标 accent；搜索源/类型切页用刻度指示 | `/` 快捷键不抢占 LX 既有热键 |
| 设置（SYSTEM SETTINGS 模态） | `settings` modal | 设置页（全页，非模态） | 设置项行 = 1px 分隔线 + 左标题（大写英文标签 + 中文副标）+ 右控件；开关用 1px 边框方框 + 实心块，不用 iOS 圆形开关 | 保持全页路由 |
| 键盘操作（←→ 切列 ↑↓ 选档 Enter 读取 Esc 返回） | `main.ts` keydown | 原有播控热键（播放/暂停/上下曲等） | **不移植为全局热键**；可在详情页显示不冲突的操作提示 | 红线 6 |
| 主题切换波纹（从选中卡扩散） | `theme-motion.ts` | 亮/暗模式或皮肤切换 | DOM 层用逐行延迟的 `transition`（≤0.9s），或详情页封面上的对角扫光 | 见 §2.4 |
| 开场（授权 → 白场 → 阵列） | `boot.ts` / `src/assets/visit/*.bin` | 应用启动 | 精简为 ≤1.8s 的「BIOS/HUD 启动条」：logo 描线 + `SYSTEM ONLINE` + 1px 进度刻度；不做 20s 原片开场 | 见 §9 资产 |
| 观测室 BGM（三轨环境音） | `public/audio` / `audio.ts` | —— | **禁止移植**（红线 3） | — |
| 交互音效（玻璃点击、打字） | `audio.ts` 音效表 | 按钮/切歌反馈 | Phase 3 可选功能：默认关 + 独立音量，Web Audio 独立 Gain 节点，不接播放音频图 | 红线 3 |
| 画质预设（性能/原始/高/极高 + 9 参数）与「超级性能」 | `render-quality.ts` / `quality-settings.ts` / `wallpaper-quality.ts` | 设置 → Rhine → 3D 渲染质量；纯 2D 降级开关 | 四档 + 自定义同名参数；「纯 2D / 超级性能」开关默认开（在 webgl 未启用时自动开） | 红线 4 |
| 屏幕完成度（颗粒/色散/暗角） | `screen-finish.ts` | 播放详情页可选「屏幕质感」 | 仅详情页可选，默认关；不进主壳层 | 性能考虑 |

---

## 7. 可复用资产清单（来自 RhineLabUI）

### 7.1 3D 模型（GLB，来自 `public/assets`）
| 文件 | 大小 | 内容 | 建议 |
|---|---|---|---|
| `archive-assembly.glb` | 3.19 MB | 6 组 assemblyPart（紧固件 / 透明盖板 / 折射环组 / 光学核心 / 信息基板 / 背板与框架），供 360° 查看器拆解 | Phase 3 视需求复制到 `src/renderer/rhine/assets/`，需核对许可与署名 |
| `archive-cassette.glb` | 3.4 MB | 主档案盒单体（预览/详情用） | 同上 |

### 7.2 程序化资产（`src/assets/visit/*`）
`visit-hero.json`（116 KB）、`visit-stock.json`（176 KB）、`visit-rotors.bin`（5.1 MB）、`visit-lighting.bin`（627 KB）、`visit-daylight.bin`（337 KB）——原片 3D 重建的流式采样/几何数据，体积大且与影片时间轴强耦合。**首期不复用。**

### 7.3 材质 / Shader / 场景代码（`src/*.ts`）
| 文件 | 可复用内容 | 适配注意 |
|---|---|---|
| `theme-material.ts` | 暗色表面色表 + `onBeforeCompile` 注入 `rhineTheme / rhineDarkSurface / rhineSubduedIndex`；`themeEnvironment` 环境插值 | 依赖 three 的 `onBeforeCompile` 钩子与自定义属性 `archiveTheme`；需保留 `customProgramCacheKey` |
| `glass-reveal.ts` | 磨砂→清晰 GLSL、`glassRevealAtHeight`、LOD 常数 | 与 `theme-material.ts` 共用 clarity 变量 |
| `internal-optics.ts` | 薄层光学玻璃（CustomBlending + 掠射角增密 `internalOpticsFragment`） | 仅 Three 材质 |
| `archive-lighting.ts` | 亮色光照基线（半球/主/补光 + 雾 + 曝光） | 直接可参考 |
| `shared-depth.ts` | `SharedDepthAO`（SSAO 与 Bokeh 共享打包深度） | 引用了 three 的 PR/私有字段（`_renderOverride`、`normalRenderTarget.textures`），**对 three 版本敏感**，升级需回归 |
| `quality-renderer.ts` + `render-quality.ts` | 四档预设、归一化校验、像素预算 8.29 MP（超级性能 0.92 MP）、EffectComposer(RenderPass + SMAA + OutputPass) | 可原样移植 |
| `theme-motion.ts` / `theme-ui.ts` | Theme Wave 时序 / 调色板插值 | 轻量，可改造复用 |
| `decryption.ts` / `document-decryption.ts` | 对角解密时间轴与 DOM 文本解密 | `document-decryption.ts` 可几乎原样移植 |
| `motion.ts` | `smooth()`、`damp()` 弹簧、`idleWave` | 可复用 |
| `screen-finish.ts` | SVG 颗粒/色散/暗角滤镜 | 默认不移植主壳层 |
| `scene.ts`（~88 KB）/ `model-viewer.ts`（~25 KB）/ `boot.ts` | 场景控制、镜头、开场 | 参考其相机/交互模型，不建议整文件搬 |

### 7.4 字体与音频
- 字体：`public/fonts/misans-webfont-4.3.1/{300,400,600,700}/` + `NOTICE.txt` + `MiSans-license.pdf`（见 §3）。
- 音频：`public/audio/*` 含观测室 BGM 三轨与 17 类交互音效（金属/玻璃点击、逐字输入、倒带等）——**BGM 禁止移植**；音效仅在后续阶段经许可确认后挑选（保留来源清单），默认关闭。

### 7.5 参考库源码的许可
- 复制任何代码/资产前须核对 `RhineLabUI/LICENSE`、`PR15-ATTRIBUTION.md`（若有）、`public/fonts/NOTICE.txt`、`README.md` 的署名要求，并在本文件末尾「移植登记」追加一行：日期 / 源文件 / 目标路径 / 许可结论 / 是否修改。本轮（Phase 0+1）**未复制任何资产**。

---

## 8. Three.js 接入 lx-music（Electron + Vue 3 + Webpack）的构建风险与路径方案

| # | 风险 | 现状证据 | 方案 |
|---|---|---|---|
| 1 | **主窗口禁用 WebGL（阻塞项）** | `src/main/modules/winMain/main.ts:120` `webgl: false` | 需用户批准红线 1 的 1 行例外（改 `true`）或走独立窗口方案；落地前 3D 模块必须检测 `canvas.getContext('webgl2')` 失败并自动 2D 降级 |
| 2 | three 版本与类型 | Rhine 用 `three ^0.183.0` + `@types/three ^0.183.0`（devDeps） | 在 LX `dependencies` 加 `three`，`devDependencies` 加 `@types/three`（版本锁定 0.183.x）；Webpack 5 原生支持 `exports` 与 `three/addons/*` 子路径；ts-loader 5.9 + TS 5.9 可解析 `.d.ts` |
| 3 | 首屏体积 | 现有 `renderer.js` 已 14.5 MiB；three 全量 min ≈ 650 KB | `rhine/three/` 内**动态 `import()`**（`const THREE = await import(/* webpackChunkName: "rhine-three" */ 'three')`）；只 import 用到的 addons（GLTFLoader、EffectComposer、RenderPass、SMAAPass、OutputPass、RoomEnvironment 等）；生产 `splitChunks.chunks:'initial'` 不会把异步 chunk 塞回主包；主壳层（2D）不静态 import three |
| 4 | GLB / 字体等资源的 dev 与 prod 路径 | dev：`http://localhost:9080`（devServer 只挂 `theme_images` 与 `public`）；prod：`file://.../dist/index.html`，`publicPath: ''`，路径含中文 | 统一用 webpack 资源模块导入（`import glbUrl from '../assets/archive-cassette.glb'`），新增规则 `test: /\.glb$/ → asset/resource, generator.filename: 'rhine-assets/[name]-[hash:8][ext]'`，dev 由 dev middleware 提供，prod 输出到 `dist/rhine-assets/`（`electron-builder` 的 `files: dist/**` 自动包含）；**不要**把 GLB 放 `src/static`（dev 不服务）也不要用 `new URL('../assets/x.glb', import.meta.url)`（`import.meta.url` 在 webpack 目标可能是 `file://`/`http://` 不一，且 `new URL` 不会被资源模块处理） |
| 5 | GLTFLoader 在 `file://` 下的 fetch | prod 为 `file://`，`webSecurity:false` 下 Electron 允许 XHR/fetch 读取本地文件，但 Chromium 对 `fetch('file://')` 行为随版本可能收紧 | 首选 `GLTFLoader.load(url)`；若实测失败，因主窗口 `nodeIntegration:true` 可 `const fs = require('fs')` 读 `ArrayBuffer` 后 `loader.parse(buffer, '', onLoad, onError)`（封装在 `rhine/three/loadGlb.ts` 内，不扩散）；GLB 内嵌贴图，无外部 .bin/贴图路径问题 |
| 6 | three 的 `transmission` 与后处理通道在低端 GPU | `MeshPhysicalMaterial.transmission` 需要额外透射渲染目标；`EffectComposer` 需多张全分辨率 RT | 提供四档画质 + 超级性能（`pixelBudget` 8.29 MP → 0.92 MP，透射分辨率 0.25–0.5）；仅在 detail 视图挂载时创建 composer；`webglcontextlost` 全部 `dispose` 并降级 |
| 7 | CSS 管线对 3D 宿主的影响 | `pxtorem` 转换 `width/height`；`VirtualizedList` 的 `contain: strict`；`#root` 不能加 `transform/filter` | 3D 容器用 CSS 变量定尺寸；宿主 `div` 不在虚拟列表内、不在 `#root` 上加滤镜；3D canvas 自身不参与 `-webkit-app-region: drag`（必须 `no-drag`），HUD 覆盖层 `pointer-events:none` |
| 8 | 渲染循环与窗口生命周期 | 主窗口可被隐藏到托盘（`main_window_hide` 事件）、最小化、全屏切换；Electron 失焦不停止 rAF | `rhine/three/RenderLoop.ts` 统一 gate：`document.hidden`、`window blur/focus`、`app_event.main_window_hide`/`show`、`IntersectionObserver(container)`、手动 `pause()/resume()`；暂停时 `cancelAnimationFrame` 且时钟 `stop()`，避免恢复时 delta 过大 |
| 9 | 桌面歌词/沙箱窗口 | 二者同样 `webgl:false`，无 3D 需求 | 不受影响；不要在这两个窗口加载 rhine/three |
| 10 | 主题联动 | 3D 暗色依赖 `themeMaterial` 注入 | 用 `html[data-rhine]` 驱动 `rhineDarkAmount` 0/1 的 tween，不改 LX 主题事件；首帧直接应用当前值 |

---

## 9. Phase 2 建议范围（2D 设计底座 + 主壳层，供审批）

**新增（全部在 `src/renderer/rhine/` 内）**
- `tokens/rhine.css`、`tokens/size.css`（CSS 变量，不动 `--color-*`）
- `theme.ts`（`data-rhine` 初始化、监听 `appSetting` 与系统深色、`rhine.enabled` / `rhine.appearance` 新设置键）
- `fonts/index.ts`、`fonts/rhine-fonts.css`、`fonts/misans-webfont-4.3.1/{400,600}/`（可选 700）
- `styles/base.less`、`styles/overrides.less`（`html[data-rhine]` 作用域下的原组件变量重映射）
- `components/`：`RhineNumber.vue`（滚动数字/文字）、`RhineTicks.vue`、`RhineFrame.vue`（1px 边框面板）、`RhineSwitch.vue`、`RhineTag.vue`、`RhineReveal.vue`（DOM 文本解密）、`RhineWindowControls.vue`（如需要统一窗口控制皮肤）
- `motion/`：`easing.ts`、`spring.ts`、`reveal.ts`、`wave.ts`、`reducedMotion.ts`
- `README.md`（目录约定）

**修改（最小侵入）**
- `src/renderer/main.ts`：`import '@renderer/rhine/tokens/rhine.css'`、`import '@renderer/rhine/fonts'`、`initRhineTheme()`
- `src/renderer/index.html`：`<html data-rhine="...">` 首屏属性（由 query 或 localStorage 预写，避免闪白）
- `src/renderer/App.vue`：根节点 `data-rhine-surface`、引入 `rhine/styles/base.less`；`#container` 内加一层 `pointer-events:none` 的 HUD 边框装饰（不改 `#root`）
- 组件皮肤（样式为主，模板仅在必要时加 class）：`assets/styles/{colors,variables,index,layout}.less`（仅追加映射变量，不改原值）、`components/layout/Aside/{index,NavBar}.vue`、`Toolbar/index.vue`、`Toolbar/SearchInput.vue`、`PlayBar/{index,FullWidthProgress,MiniWidthProgress,PlayProgress}.vue`、`PlayDetail/index.vue`（仅 2D HUD 层，不接 3D）、`base/{Btn,Input,Menu,Popup,Tab,SliderBar}.vue`、`material/Modal.vue`、`plugins/Dialog/Dialog.vue`
- 构建：`build-config/renderer/webpack.config.base.js`（`@rhine` 别名、字体 `asset/resource` 规则禁内联）、`webpack.config.prod.js`（如需 Copy 字体/许可）；`package.json`（`rhine` 设置键默认值放 `common/defaultSetting.ts`——属于 `src/common`，**需单独审批豁免**，或改用 `localStorage` 存 Rhine 偏好；推荐后者以避免触碰红线 1）
- **不动**：`src/main/`、`src/common/`、`src/renderer/{core,store,event,worker,utils/musicSdk}`、`src/renderer-lyric/`、`VirtualizedList.vue` 内部逻辑、路由表。

---

## 10. 移植登记

| 日期 | 源路径（RhineLabUI，只读） | 目标路径（lx-music-desktop） | 许可 / 署名 | 修改说明 |
| --- | --- | --- | --- | --- |
| 2026-12-27 | `public/fonts/misans-webfont-4.3.1/{400,600}/` 及 `NOTICE.txt`、`MiSans-license.pdf` | `src/renderer/rhine/fonts/misans/{regular,demibold}/`、`src/renderer/rhine/fonts/{NOTICE.txt,MiSans-license.pdf}` | 小米 MiSans 免费商用许可（随附许可与 NOTICE 原样保留，不得移除） | 仅保留 400 / 600 两字重（共 376 个 `unicode-range` 分片，`@font-face` 376 条）；重写 `rhine-fonts.css` 的 `src` 指向 webpack `asset/resource` 输出路径 `rhine-fonts/[name]-[hash:8][ext]`，禁用 base64 内联 |
| 2026-12-27 | `public/assets/archive-cassette.glb` | `src/renderer/rhine/three/assets/archive-cassette.glb` | RhineLabUI MIT License（Copyright (c) 2026 LBEILC；许可全文见 `src/renderer/rhine/licenses/RhineLabUI-MIT.txt`） | 原样复制，不修改模型；经 webpack `asset/resource` 输出为 `rhine-assets/[name]-[contenthash:8][ext]`，禁止内联；节点名由 GLTFLoader 清洗后按材质名（`Frosted_Polymer.025` → `Frosted_Polymer`）分类上材质 |
| 2026-12-27 | `public/assets/archive-assembly.glb` | ~~`src/renderer/rhine/three/assets/archive-assembly.glb`~~ | RhineLabUI MIT License（同上） | Phase 4 移除 360° 拆解查看器，Phase 5A 彻底清理该 3.34 MB 模型与 `RhineModelViewer.vue` / `viewerStage.ts` / `cassetteStage.ts` |
| 2026-12-27 | `src/{decryption,glass-reveal,document-decryption,archive-lighting,film-optics,internal-optics,theme-material,render-quality,quality-renderer,archive-drag,rolling-clock,ui-transitions}.ts`、`src/brand.ts`（矢量路径与动效曲线参考） | `src/renderer/rhine/three/{optics,lighting,decryption,glb,label,unifiedStage}.ts`、`src/renderer/rhine/motion/documentDecryption.ts`、`src/renderer/rhine/components/{RhinePlayDetail,RhineRollingClock,RhineRollingNumber}.vue` | RhineLabUI MIT License（同上）；算法/曲线/着色器要点移植并改写为 TypeScript，未整文件复制 | 光学校准参数（FEATHER .12、FROSTED_ROUGHNESS .42、CLEAR_ROUGHNESS .008、FROST_SPAN .016）、`glassRevealAtHeight` 透射 LOD、GROW/REVEAL/RETRACT 解密曲线、`DocumentDecryption` 0.95s 错相退开均保持原值；3D 代码全部隔离在 `rhine/three/` 并动态 `import()`；Phase 5A 已清理弃用的 `cassetteStage.ts` / `viewerStage.ts` / `RhineModelViewer.vue` |
| 2026-12-27 | `package.json`（对齐 `three ^0.183.0`）、`scripts/patch-rolling-number.mjs`、`@kitlangton/rolling-number@0.4.1` | `package.json`（`three ^0.183.2`、`@types/three ^0.183.1`、`@kitlangton/rolling-number ^0.4.1`）、`scripts/rhine-patch-rolling-number.mjs`、`src/renderer/rhine/licenses/{rolling-number.txt,RhineLabUI-MIT.txt}` | three: MIT；@kitlangton/rolling-number: MIT（许可全文见 `licenses/rolling-number.txt`） | 按原 `patch-rolling-number.mjs` 逻辑移植为 `scripts/rhine-patch-rolling-number.mjs`（postinstall 可重复执行，修正 rolling-number 0.4.1 的 ESM/类型入口），仅用于 `RhineRollingNumber`/`RhineRollingClock` 的 460ms 滚动编号与时钟 |

| 2026-12-27 | `src/{scene,archive-loop,archive-play-motion,film-motion,hud-projection,model-viewer,viewer-camera,archive-drag,glass-reveal,ui-transitions}.ts`（Phase 3B 参考） | `src/renderer/rhine/three/unifiedStage.ts`、`src/renderer/rhine/{archiveData,stageState,stageBridge}.ts`、`src/renderer/rhine/components/{RhineStage,RhineArchiveDrawer}.vue`、`src/renderer/rhine/three/label.ts`（`drawCoverSubstrate`） | RhineLabUI MIT License（同上）；镜头/阵列/波浪/浮标时序按原参数改写为 TypeScript，未整文件复制 | Phase 3B：单一持久 3D 主舞台（5 列 × 8 槽循环阵列）、1→2 级卡片竖直升起 + 镜头推进无缝转场、浮标与底部 HUD、专辑封面磨砂基板（`drawCoverSubstrate`）同步 360° 查看器；`ARCHIVE INDEX` 抽屉复用真实 `#left/#right` 壳层 |

> 说明：`src/renderer/rhine/` 下的组件与动效工具（`RhineNumber`、`RhineTicks`、`RhineFrame`、`RhineSwitch`、`RhineTag`、`RhineReveal`、`RhineControls` 及 `motion/*`）为按 `RHINE_DESIGN_SPEC.md` 规范原创实现的 Vue 3 / TypeScript 代码，未直接复制 `RhineLabUI` 源文件；Phase 3A 新增的 `three/*` 为按上文移植登记改写的光学/动效引擎与 3D 封套舞台。Phase 3B 新增的 `three/unifiedStage.ts`、`archiveData.ts`、`stageState.ts`、`stageBridge.ts`、`RhineStage.vue`、`RhineArchiveDrawer.vue` 与 `drawCoverSubstrate` 同为改写实现。后续阶段如复制其源码/Shader/GLB 须继续在此登记。

---

## 11. Phase 3B 实装记录（唯一 3D 主舞台 + 1→2 级转场 + 封面磨砂基板 + ARCHIVE INDEX 抽屉）

### 11.1 单一持久 3D 主舞台（`src/renderer/rhine/three/unifiedStage.ts`）
- 整个窗口只创建一个 `WebGLRenderer` / `Scene` / `PerspectiveCamera`；`App.vue` 在 `html[data-rhine]`、非纯 2D（`rhine.perf2d`）时挂载 `RhineStage.vue`（固定 2D 不再卸载舞台，只隐藏并暂停 rAF，保持 WebGL 上下文以便瞬时返回），其内部动态 `import(/* webpackChunkName: "rhine-three-unified" */ '@renderer/rhine/three/unifiedStage')`，不进入首屏同步 chunk。
- 阵列参数：`LANES = 5`、`ROWS = 8`、`COLUMN_SPACING = 5.2`、`ROW_SPACING = 0.62`、`REVEAL_LIFT = 0.4`（切换浅抬起）、`INSPECTION_LIFT = 4.05`（进入详情的竖直升起高度）、`FOCUS_RATE = 4.2`、`DETAIL_LERP_RATE = 5`。
- 镜头：overview 方向 `(-0.81, 0.326, 0.487)`、距离 `71`、`fov 12°`；detail 方向 `(-0.277, 0.238, 0.931)`、`fov 24°`、`visibleHeight = max(7.7, 12.3 / aspect)`。进入详情时 hero 从阵列位置竖直升起至 `4.05`，detail 进度超过 `0.38` 后其余阵列才渐次下沉（`smooth(clamp01((detail - 0.38) / 0.62)) * 9.5`），`detail >= 0.985` 时隐藏背景阵列，保证中途帧能同时看到“卡片从阵列升起 + 镜头推进 + 文档淡入”。
- 波浪与呼吸：切列/切行/滚轮/射线选中触发带衰减的正负高度波浪脉冲；停止操作 2.5s 后渐入 `8s + 13s` 双周期微幅呼吸（相邻槽位错相），交互或进入详情后渐退。
- 生命周期：`active && loaded && !externalPaused && !hiddenPaused && !focusPaused && !contextLost && !disposed` 才运行 rAF；抽屉打开、360° 查看器打开、固定 2D 隐藏态由 `setPaused(true)` 标为 `pausedBy=external`；`window.blur/focus`、`visibilitychange`、`webglcontextlost`（`preventDefault()` 后回退 2D 档案网格并可一键重载）、最小化（Chromium 自动冻结 rAF，实测帧计数零增长）均停止渲染。
- 数组数据映射（`archiveData.ts`，只读消费 LX store/action）：COLUMN 01 试听与最近（当前曲 + 最近播放 + 默认试听列表前 8，不足循环并标注 `· LOOP` 或 `EMPTY SLOT`）；COLUMN 02 我的收藏（`LIST_IDS.LOVE`）；COLUMN 03 推荐歌单（`songListInfo.list`，不足时自动请求一次）；COLUMN 04 热门榜单（`boards` + `boardDetail`）；COLUMN 05 搜索档案（`searchListInfos` + `searchText`，空时显示引导占位）。单曲 `playArchiveItem` 依次尝试 `item.listId/listIndex` → 默认列表按 id 或 `name+singer+source` 匹配 → 必要时 `addListMusics(LIST_IDS.DEFAULT, [music])` 后轮询等待缓存更新再播放。

### 11.2 专辑封面磨砂基板（`label.ts` `drawCoverSubstrate`）
- 基板 Canvas `1024 × 736`，cover-fit 裁剪；调色 `saturate(0.72) contrast(0.93) brightness(1.04) sepia(0.07)`，叠加暖灰纸面洗色 `rgba(234,229,221,0.26)`、上下柔光/暗角；左上角保留 `RHINE LAB / NO.XXX` 印章，右下角 `SUBSTRATE / SOURCE / NO.XXX` 微标；无封面时回退暖灰纸面网格基板（`INTERNAL DATABASE / PAPER PLATE`）。
- 统一舞台 hero 内挂 `PlaneGeometry(4.34, 3.12)` 于 `(0, 1.86, -0.002)`，材质 `MeshStandardMaterial`（map / roughness 0.9，暗色模式 color 向 `#6f7a7d` 插值），位于物理透明盖板与双环结构之后；360° 查看器同步以 `PlaneGeometry(4.34, 3.12)` 挂入 `substrate` 组，六组拆解展开时封面基板随「信息基板」层独立分离。解密前透过磨砂盖板呈柔光漫透封面，`clarity > 0` 后自上而下转为通透。

### 11.3 1→2 级转场与 Phase 3A 四项瑕疵修复
- 进入二级：单曲卡按 `Enter` 或点 `ACCESS FILE →` 触发 `playArchiveItem` 并 `setShowPlayerDetail(true)`；`RhineStage.vue` 监听 `isShowPlayerDetail` → `setHeroTrack + setMode('detail') + restartDecryption`；`RhinePlayDetail.vue` 在共享舞台模式下为透明皮肤（根 `data-shared-stage="true"`，`pointer-events:none`，仅顶栏/文档局部 `pointer-events:auto`），通过 `stageBridge` 注入对角扫描线 SVG / 标记 / 解密文本引用，`onUnifiedStageFrame` 驱动 `DocumentDecryption`。返回：`Esc`/按钮 → `setShowPlayerDetail(false)` → hero 先转正（yaw/pitch 归零）后下降，镜头同步拉回 overview。
- 歌单/榜单卡：`Enter` 或 `ACCESS FILE →` 关闭详情并打开 `ARCHIVE INDEX` 抽屉对应 2D 路由（歌单详情/榜单）；空占位卡（搜索/歌单/榜单）打开对应 2D 列表页。
- `NO.005` 裁切修复：`RhinePlayDetail.vue` 中 `.rhine-caption__no` 对滚动数字区域强制 `letter-spacing: 0` 并留左右余量；`RhineRollingNumber.vue` 监听 `document.fonts.ready`、`document.fonts loadingdone`、`ResizeObserver(parent)` 与 `window.resize`，字体或父容器字号变化后销毁并重建 rolling-number 控制器，避免以系统后备字体测量槽宽导致数字被裁切（`NO.005`、`FILE X-005`、`03 / 08` 均无边缘裁切）。
- 文档解密黑条残留修复：`DocumentDecryption` 进入 `started` 后自带基于 `performance.now()` 的独立时间推进与 `1.4s` 硬兜底定时器，不再依赖 3D 舞台 `onFrame`；`blur`/`focus` 时若已到期立即 `finish()` 并移除所有 `.document-redaction-window`。
- 二级页页脚重复修复：删除 `.rhine-doc__footer` 中多余 `• SESSION AUTHORIZED`，仅在左下角 caption 保留一份；右下角保留 `歌手 / 滚动时钟 / REINITIALIZE ↗`。
- 一级 PlayBar 时间折行修复：`PlayProgress.vue` 在 `html[data-rhine]` 下为 `.timeContent` 设置 `display: inline-flex; flex-wrap: nowrap; align-items: center; white-space: nowrap;`，子节点 `flex: none`；实测时间容器 `84 × 15 px`、`display: inline-flex`、`flex-wrap: nowrap`、`white-space: nowrap`，`00:00 / 00:00` 严格单行。

### 11.4 ARCHIVE INDEX 2D 抽屉与固定 2D / 纯 2D 模式
- 抽屉（`RhineArchiveDrawer.vue` + `stageState.ts` + `shell.less`）：不新建第二套 router-view；打开时给 `html` 设 `data-rhine-stage="drawer"`，把真实 LX `#left/#right` 壳层重排为莱茵纸面浮层（z-index 32；scrim 变暗；持久 48px 顶栏包含当前播放详情 ↗、LIGHT/DARK、固定 2D 曲库、返回 3D）。入场 300ms + 12px 位移、退出 200ms + 8px 位移（`drawerPhase: opening/open/closing`）。`/`、`ARCHIVE INDEX`、`SAVED XX`、设置按钮均走此抽屉；抽屉内触发 LX 原有 `HOTKEY_COMMON.focusSearchInput` 并兜底查找 `#toolbar input, #view input[type="search"], #view input` 聚焦搜索框，全部 2D 路由 / 虚拟列表 / 底部 PlayBar 原样工作。抽屉期间统一舞台 `setPaused(true)`（`pausedBy=external`）；抽屉/固定 2D/纯 2D 下隐藏态的舞台 HUD 与画布宿主统一 `opacity:0; visibility:hidden; pointer-events:none !important; -webkit-app-region:no-drag !important`，`#toolbar` 在三种 2D 下也强制 `no-drag`，避免隐藏拖窗区劫持搜索栏点击。
- 固定 2D（`rhine.fixed2d='1'` / `html[data-rhine-fixed2d="1"]`）：真实 `#left/#right` 常驻全屏；`<RhineStage>` 保持挂载但加 `.is-hidden` 并进入 `pausedBy=external`（rAF 冻结、0 GPU 占用、不重建 WebGL 上下文），「固定 2D ↔ 返回 3D」为瞬时切换，持久顶栏保留「← 返回 3D 阵列」。
- 纯 2D / 超级性能（`rhine.perf2d` / `html[data-rhine-perf="2d"]`）：才卸载 3D 舞台，按序释放资源后移除 canvas（不调用 `forceContextLoss()`），持久顶栏显示同款返回按钮；`stageUI.stageTransitioning` 互斥锁 + 500ms 切换防抖 + 至少 350ms 挂载冷却禁用 `perf2d` / 返回 3D 控件并提示「3D 舞台切换中…」，防止连续堆叠 WebGL2 上下文。
- 状态机约束：`returnTo3d()` 原子清零 `perf2d` / `fixed2d` 并关闭抽屉；`requestClose()`（Esc/返回 3D）同样清零两种 2D 标志；`toggleFixed2d()` 开启时立即 `closeArchiveDrawer()`、关闭时走 `returnTo3d()`；设置页开启任一 2D 模式时若抽屉打开则同步关闭，关闭时受 `stageTransitioning` 保护。
- 快捷键接管范围：`RhineStage.vue` 仅在 `overview` 且 `!drawerOpen && !isShowPlayerDetail && !viewerOpen && !isEditableTarget && !hasBlockingLayer()` 时捕获 `/`、`←/→/↑/↓`、`Enter`、`Esc`；阻塞层判断跳过隐藏/`aria-hidden` 菜单，仅在真实可见弹出菜单或 `#root.show-modal` 时让位。

### 11.5 Phase 3B 验收记录（2026-12-27，生产构建 + Electron 实机）
- 截图目录 `D:\综合\lx-music-rhine\verification-shots\phase3b-shots\`：`01-stage-overview-light.png`、`02-stage-transition-mid.png`、`03-detail-cover-frosted.png`、`04-detail-cover-clear.png`、`05-archive-index-drawer.png`、`06-stage-overview-dark.png`、`07-rhine-off-original.png`、`08-viewer-exploded.png`、`09-validation-report.md`。
- 性能与暂停：统一舞台运行 `fps≈240`（CDP 实测，帧计数随时间递增）；抽屉打开 `paused=1 pausedBy=external`，1.1s 间隔两次读取 `frames` 均为 `12220`（delta 0）；合成 `blur` 后 `paused=1 pausedBy=focus`，1s 间隔 `frames` delta 0，`focus` 后恢复 `running`；窗口最小化后 1.2s 间隔帧计数 delta 0，恢复后回到 `fps≈240`；360° 查看器打开时统一舞台 `pausedBy=external`、查看器自身 240fps，Esc 关闭后统一舞台 `running`。
- 降级与回归：`webglcontextlost` 事件 → `stageState=fallback2d`、`.rhine-stage__fallback` 2D 档案网格出现、`canvas` 数量 0，点「重新载入 3D 舞台 ↗」后恢复 `running`；纯 2D 模式卸载舞台、`canvas=0`、壳层 `opacity=1`、可一键返回；固定 2D 模式保留同一 canvas 并暂停（`paused=1 pausedBy=external`、帧计数冻结），返回瞬时恢复；关闭 Rhine 皮肤后 `html` 无 `data-rhine*` 属性、`.rhine-stage/.rhine-drawer/.rhine-detail/.rhine-viewer` 全部卸载、`canvas=0`、`#left/#right` 可见，重新启用后恢复 3D 阵列。
- 三档视口（CDP viewport 1385×896 / 1114×718 / 828×540）：overview 与 detail HUD/文档无重叠、无横向溢出，828 档 `NO.XXX` 槽宽 58px 仍无裁切；详情解密完成 `phase=clear, clarity=1`、`.document-redaction-window` 数量 0、`• SESSION AUTHORIZED` 仅 1 份。
- 控制台：各测试场景 `console.error` 与未捕获异常均为 0（仅 LX 在线音源不可用的业务提示日志，非脚本错误）。
---

## 12. Phase 6 实装记录（免安装绿色 EXE ZIP + 双通道轻量热更新系统，2026-12-27）

### 12.1 主进程热更新引擎（`src/main/modules/winMain/rhineHotUpdate.ts`）
- 数据隔离：`path.join(app.getPath('userData'), 'rhine-hot-update')`，内含 `active/`（生效前端产物）、`staging/`（下载解压校验临时区）与 `state.json`（`activeVersion / activeSha256 / activeAt / manifestUrl / pendingVerify / lastError / builtinVersion`）；兼容 `%APPDATA%` 与 `portable/` 便携模式，不触碰 `config_v2.json`。
- 入口解析 `resolveDistEntry(fileName, builtinDir)`：开发态保持 `http://localhost:9080` 与内置歌词入口；生产态优先返回 `active/<fileName>` 的 `pathToFileURL`（中文路径安全编码，`glb.ts` 以 `fs.promises.readFile` 读取 `active/rhine-assets/*.glb`），否则回退 `builtinDir/<fileName>`（`app.asar/dist/`）。
- 防变砖看门狗：应用新热更后置 `pendingVerify=true`；`winMain/main.ts` 的 `loadMainWindowEntry()` 注册一次性 `did-fail-load`（忽略非主 frame 与 `ERR_ABORTED`）/ `render-process-gone` 与 12 秒超时看门狗；渲染层 `App.vue` 挂载后调用 `rhine:hotUpdate:markHealthy` 锁定稳定态；任一步失败即停用并清空 `active/`、记录 `lastError`、自动重载内置 `app.asar/dist/index.html`（桌面歌词窗口经独立 reloader 同步恢复）。
- 私有 IPC（仅 `rhineHotUpdate.ts` 内 `ipcMain.handle`，未改 `ipcNames.ts` 与任何既有通道）：`rhine:hotUpdate:getStatus / setManifestUrl / checkRemote / applyRemote / importLocal / reloadWindow / rollbackBuiltin / markHealthy`；下载进度事件 `rhine:hotUpdate:progress`（`{ percent, transferred, total }`）。
- 远程/本地双通道：`net.fetch` 拉取 `rhine-manifest.json` 并校验 `minShellVersion`；下载补丁流式汇总 SHA-256 与字节数严格比对清单；纯 Node ZIP 解压支持 store/deflate、CRC32、Zip Slip 路径穿越校验、条目/体积上限（20000 / 512 MiB），强制校验 `index.html` 与 `renderer.js`；`staging -> active` 原子切换；本地导入支持 `.zip` 文件选择框、同目录或包内 `rhine-patch-meta.json`，缺省以 `local-<sha前8位>` 命名；`reloadWindow` 保留原 URL 查询参数（`os/osver/dt/dark/theme`）热重载主窗口与已打开的桌面歌词窗口。
- 上游阻断：`autoUpdate.ts` 在 `app.isPackaged` 且无自定义 `app-update.yml`（缺失或指向 `lyswhut/lx-music-desktop`）时静默跳过 `electron-updater`，Rhine 绿色版不会再被上游更新覆盖。

### 12.2 打包脚本与日常发版
- `build-config/build-pack.js` 新增 `rhine_zip`：`win: ['zip']`（x64）、`executableName: 'LX-Music-Rhine'`、产物名 `LX-Music-Rhine-v${version}-win-x64-portable.zip`、`publish: []` 移除上游发布源、排除 `dist/**/*.map` 与 `**/*.bat`、写入 `dist/rhine-build-info.json`、复用本机 `node_modules/electron/dist`（Electron 43.8.13）避免在线下载卡顿、幂等处理 `better-sqlite3/binding.gyp(.bak)`、产物复制到 `D:\综合\lx-music-rhine\release\`。
- `build-config/pack-rhine-patch.js`：仅打包 `dist/` 运行必需前端文件（排除 `main.js`、`dbService.worker.js`、`user-api-preload.js`、`src_main_utils_*`、`userApi/`、`.map`、`.rhine-build-rev`），保留全部 `rhine-fonts/*.woff2`（376 个）与 `rhine-assets/archive-cassette-*.glb`，在包内写 `rhine-patch-meta.json`，并生成 `rhine-manifest.json` 与同目录 `rhine-patch-meta.json`（SHA-256、size、version）。
- `package.json`：`npm run pack:rhine:zip`（四入口生产构建 + 绿色 ZIP 到 `release/`）；`npm run pack:rhine:patch`（四入口生产构建 + 补丁 ZIP / manifest 到 `release/`）。日常发版只需按需执行这两条命令之一/两者，再将 `release/` 中 `rhine-hot-patch-*.zip` 与 `rhine-manifest.json` 上传到发布页即可。

### 12.3 设置页接入（`SettingRhine.vue` 05 / 热更新管理）
- 底部新增「05 / 热更新管理（免重装升级前端）」：运行状态徽标（`内置出厂版` / `热更已激活 · vX.Y.Z`）、内置版本号与 Commit、`pendingVerify` / `lastError` 提示、远程 `rhine-manifest.json` 地址输入与保存、`检查远程热更新`（展示版本/说明/体积/发布时间，不兼容壳版本时提示整包升级）、`下载并应用热更新`（实时进度条）、`导入本地补丁包 (.zip)`、`立即热重载生效`（待生效高亮）、`恢复内置出厂版` 与热更目录展示。

### 12.4 Phase 6 验收记录（2026-12-27，独立解压 EXE 真机）
- 产物：`D:\综合\lx-music-rhine\release\LX-Music-Rhine-v2.12.7-win-x64-portable.zip`（170,392,327 bytes，ZIP 根目录直接为 `LX-Music-Rhine.exe`，无任何 `.bat`）；`rhine-hot-patch-v2.12.7-afdc73b.zip`（22,057,775 bytes，SHA-256 `c3f7349cc586035311ebc817f090de65fc85d852472bd145ef06e448bc84b7eb`）；`rhine-manifest.json`；`rhine-patch-meta.json`。
- 独立解压 `release\_verify_unpacked\LX-Music-Rhine.exe` 直接启动：窗口正常、3D 9×32 阵列渲染、`better-sqlite3` 与原生模块无 ABI 报错（主进程日志确认跳过上游自动更新）、`archive-cassette-13c166c7.glb`（3,565,116 bytes）与 376 个 MiSans woff2 完整、重载后 `console.error` / 未捕获异常 / HTTP >=400 / loadingFailed 均为 0；字体 `document.fonts` 实际加载 33 个字重分片。
- 端到端热更闭环：本地临时 HTTP 服务提供调整后的 `rhine-manifest.json` 与补丁 ZIP → 设置页保存地址 → 检查到 `2.12.7-rhine.afdc73b` → 下载并应用（135 次进度事件，SHA-256 校验通过，`active/` 含 376 woff2 + GLB + `index.html`/`renderer.js`，无 `.map`/`main.js`）→ 点击「立即热重载生效」加载 `userData/rhine-hot-update/active/index.html`（保留原查询参数），`pendingVerify` 自动置 `false`；本地补丁 ZIP 导入（读取 sidecar `rhine-patch-meta.json`）与立即热重载同样通过；「恢复内置出厂版」回到 `app.asar/dist/index.html` 并清空 `active/` 与状态；故意导入仅含 `BROKEN HOT PATCH` 且不发 `markHealthy` 的坏补丁 → 12 秒后看门狗自动清空 `active/`、记录 `lastError: 热更新加载失败，已自动回滚内置版本：12 秒内未收到渲染层健康心跳` 并自动重载内置版，无白屏。
- 验收截图目录：`D:\综合\lx-music-rhine\verification-shots\phase6-shots\`（`phase6-exe-main-builtin.png`、`phase6-remote-update-found.png`、`phase6-remote-update-pending.png`、`phase6-hot-active-setting.png`、`phase6-watchdog-auto-rollback.png`）。

---

## 13. 紧急 P0 修复记录（3D 抽屉搜索栏被拖窗区劫持 + 固定 2D 返回 3D / WebGL 生命周期，2026-12-28）

### 13.1 修复内容
- 拖窗区与搜索聚焦：`RhineStage.vue` 为 `.is-drawer` / `.is-hidden` 下全部 HUD（top/callout/bottom/hints）与画布宿主强制 `opacity:0; visibility:hidden; pointer-events:none !important; -webkit-app-region:no-drag !important`，`.is-detail .rhine-stage__top` 也显式 `no-drag`；`RhineArchiveDrawer.vue` 的 `scheduleFocusSearch()` 兜底选择器改为 `#toolbar input, #view input[type="search"], #view input`，`shell.less` 在 `drawer / fixed2d / perf2d` 下把 `#toolbar` 及其输入控件统一设为 `no-drag`（整窗拖拽由 48px `.rhine-drawer__chrome` 接管）。
- 解耦固定 2D 与 WebGL 销毁：`App.vue` 的 `showStage` 改为 `rhineState.enabled && !rhineState.perf2d`；固定 2D 不再卸载 `<RhineStage>`，改为 `.is-hidden` 隐藏 + `applyExternalPause()` 增加 `rhineState.fixed2d` 暂停 rAF（`pausedBy=external`、0 GPU 占用、不重建上下文），`RhineStage` 的键盘监听与 9s 数据刷新在 fixed2d 下跳过；只有纯 2D（`perf2d`）才卸载舞台释放资源。
- WebGL 生命周期与互斥锁：`unifiedStage.ts` 的 `dispose()` 移除 `this.renderer.forceContextLoss()`（保留完整有序释放与 `canvas.remove()`）；`stageState.ts` 新增响应式 `stageUI.stageTransitioning`、`STAGE_SWITCH_DEBOUNCE_MS = 500` 与 `startStageSwitchDebounce / clearStageSwitchDebounce`；`RhineStage.mountStage()` 进入即占锁，`finally` 中等满至少 350ms 且覆盖 500ms 切换窗后释放，所有 `perf2d` / 返回 3D / 固定 2D 控件在切换期间 `disabled` 并显示「3D 舞台切换中…」。
- 状态机：`RhineArchiveDrawer.returnTo3d()` 原子 `setRhinePerf2d(false); setRhineFixed2d(false); closeArchiveDrawer()`；`requestClose()` 同样清零两种 2D 标志；`toggleFixed2d()` 开启即关闭抽屉、关闭直接 `returnTo3d()`；`SettingRhine` 开启固定 2D / 纯 2D 且抽屉打开时同步关闭；`RhinePlayDetail` 的 2D/3D 切换按钮一并加锁保护。
- 改动文件：`src/renderer/App.vue`、`src/renderer/rhine/stageState.ts`、`src/renderer/rhine/three/unifiedStage.ts`、`src/renderer/rhine/components/{RhineStage,RhineArchiveDrawer,SettingRhine,RhinePlayDetail}.vue`、`src/renderer/rhine/styles/shell.less`、`docs/RHINE_DESIGN_SPEC.md`。

### 13.2 验收记录（2026-12-28，生产构建 + Electron 实机）
- ESLint 0 error；`npm run build:renderer` 成功。
- 3D 搜索栏：`/` 打开抽屉后计算样式 `#toolbar` 为 `no-drag`、`.rhine-stage__top` / 画布宿主为 `hidden + pointer-events:none + no-drag`；真实系统鼠标点击搜索框后聚焦成功，系统级输入「晴天」+ Enter 命中 `#/search?text=晴天&source=kw&type=music` 并返回结果；固定 2D 下同样真实点击输入「稻香」+ Enter 正常搜索。
- 固定 2D ↔ 返回 3D：从抽屉顶栏与「设置 → RHINE 终端」两条路径各 10 次压测全部通过；进入后同一 canvas 对象保持、`paused=1 pausedBy=external`、帧计数冻结、新建 WebGL 调用 0、`webglcontextlost` 0；返回时 DOM 去隐藏 `≤0.8ms`、host 立刻 `running`，随后帧计数恢复增长，最终 canvas 数 1、控制台 0 报错。
- 纯 2D ↔ 返回 3D：3 次（顶栏 / 设置页 / 顶栏）全部通过；进入 `perf2d` 立即卸载舞台且 DOM canvas 0，500ms 防抖锁实测 510.7–511.7ms（返回按钮 disabled 且文案「3D 舞台切换中…」），锁期间 synthetic 点击被拦截；返回挂载阶段 `.rhine-stage__transition` 显示「3D 舞台切换中…」、顶栏 3D 工具按钮 disabled，锁定持续 600.8–660.3ms（含 ≥350ms 冷却），16 次快速重入尝试均被拦截；每轮返回仅新建 1 个 `webgl2` 上下文，`WEBGL_lose_context.loseContext()` 调用 0 次、`webglcontextlost` 0 次、canvas 始终 1、3D 恢复 `running` 且帧计数增长，console error / exception 0，无 `forceContextLoss` 或上下文丢失警告。
- 验收截图：`D:\综合\lx-music-rhine\verification-shots\p0-fix-rhine-p0-*.png`（抽屉搜索、固定 2D 压测、纯 2D 锁定/返回 3D 等 15 张）。
- 打包与独立 EXE 复验（2026-12-28，`f4bc07a`）：`npm run pack:rhine:zip` → `release/LX-Music-Rhine-v2.12.7-win-x64-portable.zip`（170,393,317 bytes，SHA-256 `c024c394089be1b247f60eea4e98f359b76d2005afb9e96fb9e70a2b73ae7d65`，ZIP 根目录直接为 `LX-Music-Rhine.exe`，无 `.bat`）；`npm run pack:rhine:patch` → `release/rhine-hot-patch-v2.12.7-f4bc07a.zip`（22,058,549 bytes，SHA-256 `23cdde36dd3a3eb171c89b0a4d68d7c80ef6f46eb2369c37de70b9c38667c76e`，455 个前端运行文件、无 `main.js`/`.map`，`rhine-manifest.json` 版本 `2.12.7-rhine.f4bc07a`，`rhine-patch-meta.json` commit `f4bc07a`）。解压到 `release/_verify_unpacked/` 启动 `LX-Music-Rhine.exe`（`app.asar/dist/rhine-build-info.json` commit `f4bc07a`）复验：真实系统鼠标点击 3D 抽屉搜索框并输入「晴天」回车命中结果（activeElement=INPUT、`inputValue=晴天`、`#/search?text=晴天...`）；固定 2D 下真实鼠标点击输入「稻香」回车正常搜索并返回 3D；抽屉顶栏路径 10 次与设置页路径 10 次固定 2D↔3D 压测全部通过（同 canvas、新建 WebGL 0、lost 0、`≤1ms` 切回、帧恢复）；纯 2D↔3D 3 次压测全部通过（锁定 516.6–519.4ms / 601.9–614.9ms，每轮仅新建 1 个 `webgl2` 上下文共 3 个，`loseContext` 0、lost 0、16 次重入均拦截、console error / exception 0）。
- 独立 EXE 验收截图：`verification-shots/p0-fix-exe-rhine-p0-*.png`（5 张）。
