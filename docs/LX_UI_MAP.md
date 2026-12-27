# LX Music 前端架构测绘（LX_UI_MAP）

> 测绘对象：`lx-music-desktop` v2.12.7（`master` @ `84b4638`，分支 `feat/rhine-ui`）
> 范围：`src/renderer/` 全量 + 与渲染层直接相关的 `src/main/`、`src/common/`、`src/renderer-lyric/`、构建配置。
> 结论用于 RhineLabUI 换皮施工的边界判断；**本文档不含任何源码改动建议以外的实现**。

---

## 1. 技术栈与构建基线

| 项 | 值 |
|---|---|
| 框架 | Vue 3.3.2（Options API 为主，`<script setup>` 仅少量） |
| 路由 | Vue Router 4.3.0，`hash` 模式 |
| 状态 | **无 Vuex / Pinia**，模块级 `reactive`/`ref` 单例 |
| 语言 | TS 5.9（主进程/公共库）+ JS + Vue SFC（渲染层） |
| 打包 | Webpack 5.106.2，4 个入口：`renderer`(9080) / `renderer-lyric`(9081) / `main` / `renderer-scripts`(userApi 预加载) |
| 样式 | Less + CSS Modules（`<style lang="less" module>`）+ `postcss-pxtorem`（rootValue 16） |
| 运行时 | Electron 43.8.13，主窗口 `contextIsolation:false`、`nodeIntegration:true`、`webSecurity:false`、**`webgl:false`** |
| 原生模块 | `better-sqlite3` 12.9.0（主进程 worker，独立 `dbService.worker.js`） |
| 开发入口 | `npm run dev` → `build-config/runner-dev.js`：并行 4 个 webpack watch + 编译完成后 `electron . --inspect=5858 [--no-sandbox]` |

构建配置关键点（`build-config/renderer/`）：
- `webpack.config.base.js`：`output.publicPath: ''`；图片/字体规则 `asset` + `maxSize: 10000`（<10KB 内联为 base64）；媒体 `asset/resource` → `media/[name]-[hash:8][ext]`；`.vue` 用 `vue-loader`；`<style module>` 的 `localIdentName` 开发为 `[path][name]__[local]--[hash:base64:5]`，生产为 `[hash:base64:5]`，并开启 `exportLocalsConvention: 'camelCase'`；`<style>`（非 module）走 `css-loader` → `postcss-loader`。
- `webpack.config.dev.js`：`devServer` 静态目录仅挂了 `src/common/theme/images`（`/theme_images`）与 `public`（歌词窗口），**没有挂 `src/static`**；渲染层找不到的静态路径会 fallback 到 `/index.html`。
- `webpack.config.prod.js`：`CopyWebpackPlugin` 将 `src/static` 拷到 `dist/static`；`optimization.splitChunks = { chunks: 'initial', minChunks: 2 }`（异步 chunk 自动拆分）。
- `postcss.config.js`：`pxtorem` 只转换白名单属性：`font`、`font-size`、`letter-spacing`、`padding*`、`margin*`、`height`、`width`、`*-height`、`*-width`、`flex`、`::-webkit-scrollbar`、`top/left/bottom/right`、`border-radius`、`gap`；`selectorBlackList: ['html', 'ignore-to-rem']`；`exclude: /node_modules/`。
- 路径别名（`webpack.config.base.js`）：`@common` → `src/common`，`@renderer` → `src/renderer`。

> ⚠️ `pxtorem` 会把新组件里写在上述属性上的 `px` 数值（如 `height: 1px`、`width: 14px`）转成 `rem`，而 `html` 的 `font-size` 由 `appSetting['common.fontSize']` 与全屏自适应动态决定 → HUD 固定像素刻度会随用户字号设置/全屏缩放变形。Rhine 的尺寸 Token 必须定义成 CSS 变量（`--rhine-*`）再以 `var()` 使用（`pxtorem` 不处理 `var()`），或使用 `.ignore-to-rem`。

---

## 2. 视图树（`src/renderer/components/layout` + `views`）

```
App.vue  (#root > #container.view-container)
├─ layout-aside  #left                         Aside/index.vue
│   ├─ ControlBtns（common.controlBtnPosition === 'left' 时显示 最小化/最大化/关闭）
│   ├─ 品牌 logo（否则显示）
│   └─ NavBar.vue  →  list: Search / SongList / Leaderboard / List / Download / Setting
│                      （route.meta.name 高亮；download.enable=false 时隐藏下载项）
├─ #right
│   ├─ layout-toolbar  #toolbar               Toolbar/index.vue
│   │   ├─ SearchInput（route=search 时隐藏，显示当前页标题）
│   │   └─ ControlBtns / logo（common.controlBtnPosition === 'right' 时显示）
│   ├─ layout-view  #view                     View.vue
│   │   └─ <router-view>（每个 view 绝对定位铺满，v-show/keep 由路由切换，带 300ms 过渡）
│   └─ layout-play-bar  #player               PlayBar/index.vue
│       ├─ MiniWidthProgress.vue 或 FullWidthProgress.vue（common.playBarProgressStyle 决定，内含 PlayProgress）
│       └─ PlayBar 控件：PlayInfo（封面/歌名/歌手）、播放模式、上一曲/播放暂停/下一曲、歌词按钮、播放队列、音效、音量、收藏/更多
├─ layout-icons                               SvgIcon 雪碧图（assets/svgs/*.svg 自动扫描）
├─ layout-play-detail                          PlayDetail/index.vue（#root 内全屏覆盖层，z-index:10）
│   ├─ bg 背景层（主题背景/高斯模糊）+ 拖动/双击关闭
│   ├─ ControlBtnsLeftHeader.vue（3 个圆点：收藏/评论/更多，drag 区）
│   ├─ ControlBtnsRightHeader.vue（收起按钮、最小化/最大化/关闭按钮，drag 区）
│   ├─ 左侧信息：封面图、歌曲名、歌手、专辑、音质标签
│   ├─ LyricPlayer.vue（歌词滚动/翻译/逐行高亮，依赖 core/useApp/usePlayer/useLyric）
│   ├─ MusicComment.vue（评论面板，可切换）
│   ├─ PlayBar（详情页内底部，复用 Progress）
│   └─ AudioVisualizer.vue（频谱可视化，依赖音频分析器）
├─ modal-change-log / modal-update / modal-pact(首次启动协议) / modal-sync-mode / modal-sync-auth-code
└─ 全局插件（挂到 #root）：
    ├─ plugins/Dialog → 命令式 `$dialog`（Dialog.vue / DialogBtn.vue）
    ├─ plugins/Tips   → `$tips` toast
    ├─ base/Menu.vue  → 右键菜单（teleport #root）
    ├─ base/Popup.vue → 通用浮层（teleport #root）
    └─ material/Modal.vue → 通用模态框（teleport #root，随机 enter/leave 动画）
```

### 2.1 页面路由表（`src/renderer/router.ts`）

| path | name | 组件（`views/`） | 说明 |
|---|---|---|---|
| `/search` | `Search` | `Search/index.vue` | 搜索页：`base-tab` 切源（kw/kg/tx/wy/mg）+ 切类型（音乐/歌单），内部 `Search/MusicList`（→ `OnlineList` → `VirtualizedList`）、`Search/SongListList`、`BlankView` |
| `/songList/list` | `SongList` | `songList/List/index.vue` | 歌单分类：`SortTab` + `TagList` + `ListView`（歌单卡片）+ `SongList` |
| `/songList/detail` | `SongDetail` | `songList/Detail/index.vue` | 歌单详情：歌曲列表（`OnlineList`） |
| `/leaderboard` | `Leaderboard` | `Leaderboard/index.vue` | 排行榜：`BoardList` + 榜单歌曲 `OnlineList` |
| `/list` | `List` | `List/index.vue` | 我的列表：`MyList`（列表管理）+ `List/MusicList`（本地/收藏/试听列表歌曲，虚拟滚动） |
| `/download` | `Download` | `Download/index.vue` | 下载管理：进行中/已完成（`VirtualizedList`） |
| `/setting` | `Setting` | `Setting/index.vue` | 设置：`SettingList` 侧栏 + `SettingBasic/Play/PlayDetail/DesktopLyric/Download/Search/Network/HotKey/OpenAPI/Other/Backup/Update/Sync`，子弹窗 `ThemeEditModal`、`ThemeSelectorModal`、`UserApiModal`、`UserApiOnlineImportModal`、`DuplicateMusicModal` 等 |
| `/:pathMatch(.*)*` | — | redirect → `/search` | 兜底 |

- 全部路由**静态 import**（无懒加载），页面切换由 `View.vue` 的 `<transition>` 控制。
- `router.afterEach`（非 `/songList/detail`）把 `{ name, query }` 写入 `localStorage` 的 `viewPrevState`；下次启动 `core/useApp/index.ts` 的 `useInitViewPrevState` 读取并 `router.replace` 恢复。
- 启动参数（`odt` 开 devtools、`dt` 禁用透明窗口、`link` deeplink、`theme` 主题注入）由 `useHandleEnvParams`、`useDeeplink` 处理；`useInitUserApi`、`useInitUpdate`、`useInitDownload` 等异步初始化在 `useApp` 中依次触发。

---

## 3. 状态 Store（`src/renderer/store/`）

无集中式 store 框架；每个文件导出 `reactive`/`ref` 单例，组件直接 `import { xxx } from '@renderer/store/xxx'`。事件总线为 `window.app_event`（主进程/窗口级）与 `window.key_event`（全局快捷键），由 `event/index.ts`、`event/keyEvent.ts` 注册。

| 模块 | 关键导出 | 说明 |
|---|---|---|
| `store/index.ts` | `apiSource`、`proxy`、`sync`、`openAPI`、`windowSizeActive`、`sourceNames`、`isShowPact`、`versionInfo`、`userApi`、`isFullscreen`、`themeShouldUseDarkColors`、`qualityList`、`themeInfo` | 全局杂项；`initTheme`（L139）读 `theme=` query / `theme_change` 派发；`setWindowSize` 计算 `window.lx.rootOffset`（透明窗口 8px，非透明 0） |
| `store/setting.ts` | `appSetting`（reactive）、`updateSetting(path, val)` | 镜像 `window.lxData.appSetting`，写回主进程 `set_app_setting`；设置项键名见 `common/defaultSetting.ts`（`common.*`、`play.*`、`player.*`、`download.*`、`search.*`、`network.*`、`hotKey.*`、`openAPI.*`、`sync.*`、`desktopLyric.*`…） |
| `store/player/state.ts` | `state`（playState/musicInfo/playIndex/playListId…）、`isShowPlayerDetail`、`playerMusicInfo`、`lyric` | 播放器状态 + **播放详情页开关** |
| `store/player/action.ts` | `playMusic`、`playNext`、`playPrev`、`togglePlay`、`collect`、`togglePlayDetail`… | 对 `window.lx.player` 的封装与事件响应 |
| `store/player/{playProgress,playbackRate,volume,lyric}.ts` | 进度、倍速、音量、歌词 | 高频 ref，进度驱动 PlayBar/详情页 |
| `store/list/state.ts` / `action.ts` / `listManage.ts` | `userLists`、`defaultList`、`loveList`、`tempList` 等；增删改移/排序/去重 | 我的列表 |
| `store/list/useListScroll/` | 列表滚动位置记忆、定位当前播放 | 与 `VirtualizedList` 的 `scrollToIndex` 协作 |
| `store/songList/{state,action}.ts` | 歌单分类/标签/列表/详情 | 在线歌单 |
| `store/search/{state,music,songlist}.ts` | 搜索源、类型、页码、文本、结果 | 与路由 query 双向同步（`beforeRouteEnter/Update`） |
| `store/leaderboard/`、`store/download/`、`store/dislikeList/`、`store/soundEffect/`、`store/hotSearch/` | 对应业务状态 | — |

---

## 4. IPC 与主/渲染边界

- **渲染层唯一 IPC 出口**：`src/renderer/utils/ipc.ts`。内部用 `@common/rendererIpc`（薄封装 `ipcRenderer.invoke/send/on`）与 `@common/ipcNames`（176 行，按 `common / player / dislike / list / userApi / sync / download / lyric / openAPI / …` 分组）。通道名均从 `window.lxData.ipc` 或常量取。
- **主进程模块**（`src/main/modules/`）：`winMain`（主窗口）、`winLyric`（桌面歌词窗口）、`commonRenderers`（资源/主题/字体列表）、`hotKey`、`openApi`、`sync`、`userApi`（自定义源沙箱，独立 `user-api-preload.js` + `preload.js`）。主进程入口 `src/main/index.ts` → `app.ts`（`setUserDataPath`：便携模式或 `%APPDATA%/lx-music-desktop`）。
- **数据面**：渲染层 IPC → 主进程 `worker/dbService`（`dbService.worker.js` + `better-sqlite3`，库文件 `LxDatas/lx.data.db`）与 `LxDatas/*.json`。**换皮绝不触碰这一层。**
- **音频面**：播放/解码/音效在**渲染层**：`core/player/*`（`HTMLAudioElement` + Web Audio 图）、`plugins/player/*`、`plugins/player/audioContext/*`、`pitch_shifter.audioWorklet.js`。`AudioVisualizer` 读取其分析器节点。任何 Rhine 动效不得接入该图（见 AGENTS.md 红线 3）。
- **窗口/事件面**：主进程 `sendEvent` → `app_event.*`；渲染层 `window.app_event` 上注册 `onThemeChange`、`onLanguageChange`、`onSysFontChange`、`onPowerModeChange`、`main_window_hide` 等（`core/useApp/useEventListener.ts`、`event/index.ts`）。
- **桌面歌词窗口**：独立入口 `src/renderer-lyric/`（独立 webpack 配置、端口 9081、`lyric.html`），主进程 `modules/winLyric/main.ts` 创建独立 `BrowserWindow`（`frame:false`、`transparent:true`、`alwaysOnTop`、`skipTaskbar`、`webgl:false`、`resizable:false`），与主窗口只通过主进程状态/IPC 同步歌词与样式。**主 UI 改造需确保不影响其窗口创建与设置项（`desktopLyric.*`）。**

---

## 5. 主题系统（换皮的核心约束）

LX 的主题是「**内置/自定义主题配置 → 运行时 CSS 变量注入**」，与 Less 变量并存：

1. **静态 Less 变量**：`assets/styles/colors.less`（`@color-primary` 等调色板）与 `variables.less`（尺寸 `--height-toolbar: 60px`、`--height-player: 64px`、`--width-aside: 64px`、`--radius-*`、字体栈等）。组件 Less 中大量 `var(--color-*)` 与少量 Less 变量混用。
   - 布局尺寸变量：`--width-aside: 64px`、`--height-toolbar: 60px`、`--height-player: 64px`、`--radius-*`（都是 CSS 变量，不是 Less 编译期常量）。
2. **主题数据**：`src/common/theme/createThemes.js` 定义内置主题数组 → `npm run build:theme` 生成 `src/common/theme/index.json`（内置多套亮/暗配色）。每套主题由 `config.primary / font / --color-app-background / --color-main-background / --color-nav-font / --background-image / --color-btn-* / --color-badge-*` 组成。
3. **色阶派生**：`src/common/theme/utils.js` 的 `createThemeColors(theme)` 生成：
   - `--color-primary` 及 `--color-primary-{light,dark}-{100..1000}`、`--color-primary-light-{n}-alpha-{a}`；
   - 灰色阶 `--color-000/050/…/1000`（`--color-font`、`--color-font-label`、`--color-border`、`--color-background`、`--color-main-background`、`--color-app-background`、`--color-scrollbar`、`--color-hover`、`--color-active` 等全部由灰阶/主题字段拼出）。
4. **首屏注入**：主进程创建窗口时把完整 theme 对象塞进 URL query（`winMain/main.ts:132` `theme=encodeURIComponent(JSON.stringify(theme))`），`index.html` 内联脚本解析后 `window.setTheme(colors)` 写入 `<style id="lx-theme">`（挂到 `document.head`/`body`）——首屏无主题闪烁。
5. **运行时切换**：`store/utils.ts:67 applyTheme(theme)`（`buildThemeColors`）→ `window.setTheme(...)`；触发路径：`store/index.ts:99 initTheme` 监听 `window.app_event.onThemeChange`；切换由 `store/setting.ts` 的 `theme.id / theme.lightId / theme.darkId / theme.auto` → 主进程重算 → `theme_change` 事件。
6. **字号缩放**：`html { font-size: calc(...) }` 初值由 `common.fontSize`（默认 16px）与全屏 `getFontSizeWithScreen` 计算；`pxtorem` 使绝大多数 px 尺寸随之缩放。
7. **样式作用域**：`App.vue` 的 `@import './assets/styles/index.less'`（全局变量、`:root` 默认、滚动条、通用类 `.btn/.input/.list-item/.badge…`）+ `assets/styles/layout.less`（布局骨架、动画 keyframes）；组件内 `<style module>` 为主，少量全局 `<style>`。

**对 Rhine 的含义**：
- 不能直接改写 `--color-primary` 等既有变量（会破坏用户自定义主题与 ThemeEditModal）。
- Rhine 应使用独立命名空间 `--rhine-*`，并做一层「LX 主题 → Rhine 表面」映射（`--rhine-paper` 等），以 `html[data-rhine='light'|'dark']` 切换；是否覆盖原有主题由独立开关 `rhine.enabled` 控制，关闭即 100% 回退原版外观。
- 需要关注 `--color-app-background` 可能是用户图片或 `var(--color-primary-light-600-alpha-700)`；Rhine 背景层需要在其上绘制自己的纸面/雾面底。

---

## 6. 高风险改造清单（施工前必读）

### R0（新增，最高优先级）主窗口 `webgl: false`
`src/main/modules/winMain/main.ts:120` 与 `winLyric/main.ts:163`、`userApi/main.ts:95` 均显式 `webgl: false`。**Electron 该开关为 false 时 `canvas.getContext('webgl2'/'webgl')` 不可用，Three.js 在主窗口无法创建上下文。** 这不属于渲染层可绕过的问题：
- 方案 A（推荐）：申请宪法红线 1 的最小例外，只在 `winMain/main.ts` 将 `webgl` 改为 `true`（1 行），并在 AGENTS.md「例外登记」记录。
- 方案 B（不改 main）：在独立 `BrowserWindow`（新建 `rhine` 窗口类型，允许 webgl）中承载 3D，主窗口只留 2D；代价是跨窗口同步状态、额外 IPC 与窗口管理。
- 另注意 `transparent: !dt`、`hasShadow: dt`、`resizable: false`、`frame: false`：透明窗口下 WebGL 合成在某些 GPU 驱动上可能有性能/黑边问题，需实测；`resizable:false` 意味着 3D 画布尺寸相对稳定，但仍要监听全屏切换（`fullscreenable: true`）触发的 resize。

### R1 虚拟滚动列表
- 组件：`components/base/VirtualizedList.vue`（固定 `itemHeight`，外层 `overflow-y: auto; contain: strict`，绝对定位行 + 上下缓冲阈值，`requestAnimationFrame` 批量渲染，滚动时 `pointer-events: none`，`scrollToIndex` 为自实现 300ms 缓动且可取消）。
- 使用方：`base/MusicList.vue`、`material/OnlineList/index.vue`、`views/List/MusicList/index.vue`、`views/Download/index.vue`、`views/List/MyList/components/DuplicateMusicModal.vue`。
- 风险：任何改变行高的皮肤（更大字号、padding、badge 换行）都会破坏绝对定位；行内 `backdrop-filter`/`filter`/大面积 `box-shadow` 会拖垮滚动帧率；`contain: strict` 要求子元素不能溢出到行外。
- 约束：**只换颜色/边框/字重，不改 `itemHeight`、padding 垂直值、display 结构**；Rhine 的 HUD 刻度/编号只能落在列表外的容器（如列表头部、侧栏计数）或行内已有的固定宽度单元格里；必要时通过 CSS 变量微调颜色。

### R2 右键菜单
- `components/base/Menu.vue`：`<teleport to="#root">`，`position: absolute`，`left/top = location.x - window.lx.rootOffset + 2 / location.y - rootOffset`；`useMenuLocation.js` 用 `transform: scale(.8,.7) → scale(1) translate(x,y)` 做展开/边界避让；监听 `document` click 自动关闭；`Menu` 还承担播放列表/歌单的操作菜单（新增/重命名/删除/排序）。
- 风险：`#root`/菜单的 `offsetParent` 若被新样式加 `transform/filter/perspective` 破坏，定位会整体偏移；`backdrop-filter` 在 `#root` 上会创建包含块并让 fixed/absolute 计算变化；`rootOffset=8` 是透明窗口的视觉边距（`store/index.ts:149`），Rhine 的窗口圆角/边框/阴影必须与 8px 透明边距对齐，不能直接改成 `border-radius` 贴边。
- 约束：菜单只做视觉覆盖（背景、字色、边框、hover 色），不改定位逻辑；不要给 `#root`、`#container`、`#view` 加 `transform`/`filter`/`perspective`/`contain: paint`。

### R3 自定义弹窗 / 浮层
- `plugins/Dialog`（命令式 `$dialog({ title, message, btns })`，`createApp` 挂载到 `#root`）、`material/Modal.vue`（teleport `#root`，`showModal` 时给 `#root`/`#view` 加 `show-modal` 类，背景透明联动；随机 `animated` 进出动画，`maxWidth 76% / maxHeight 76%`）、`base/Popup.vue`（固定定位、`getBoundingClientRect` 计算、`- rootOffset`）、`UpdateModal`、`PactModal`（首启协议）、`ChangeLogModal`、`SyncModeModal`、`SyncAuthCodeModal`、设置页子弹窗（`ThemeEditModal`、`UserApiModal` 等）。
- 风险：层级（`#root > #container` 内 `z-index` 体系、`#view` 与 `#player` 的相对层级）、`show-modal` 联动样式、弹窗内容大量使用全局 `.btn/.input/.list-item` 类；Rhine 覆盖全局类会同时命中弹窗与设置页。
- 约束：保留所有弹窗的 `teleport` 目标与 `show`/`close` 契约；Rhine 样式采用 `[data-rhine]` 前缀限定作用域；首次协议文案/按钮逻辑不动。

### R4 无边框拖拽区与窗口控制
- `Aside/index.vue`：`#left` 在非全屏时 `-webkit-app-region: drag`；`NavBar .list` 为 `no-drag`；`ControlBtns` 按钮 `no-drag`。
- `Toolbar/index.vue`：`#toolbar` 为 `drag`；`.search`、`.control-btn`、`button` 均 `no-drag`；搜索框 input 需可聚焦。
- `PlayDetail/ControlBtnsLeftHeader.vue`：`-webkit-app-region: drag`，内部 `button`/`.contro-btn` `no-drag`；`ControlBtnsRightHeader.vue` 同理（收起/最小化/最大化/关闭）。
- `PlayDetail/index.vue`：`.container` 为 `no-drag`（避免整页误拖），`bg` 可拖动关闭（`@mousedown` 逻辑）。
- 全屏时上述 `drag` 通过 `computed` 取消（`isFullscreen`）。
- 约束：任何新增的绝对定位装饰层（HUD 角标、扫描线、玻璃反光 `::after`）必须 `pointer-events: none` 且不遮挡拖拽区；`drag` 元素的后代不能是 `no-drag` 以外的可交互控件；不要在整个 `#root` 上加 `user-select: none` 影响输入框选中。

### R5 独立桌面歌词窗口
- `src/renderer-lyric/` 是独立 webpack 入口（端口 9081），有自己的 `App.vue`、`Lyric.vue`、`PlayBar.vue` 与样式；由 `modules/winLyric` 单独创建窗口（`transparent`、`frame:false`、`alwaysOnTop`、`webgl:false`）。
- 约束：主 UI 改造不得改动 `renderer-lyric` 与 `winLyric`；若未来要统一风格，只能通过共享 token（`rhine/tokens`）由 `renderer-lyric` 自行引入，且不改变其窗口行为与 `desktopLyric.*` 设置项。

### R6 其它
- **过渡动画**：`View.vue` 路由切换 300ms `fade`；`PlayDetail` 进入/离开依赖 `isShowPlayerDetail` + CSS 过渡，背景模糊（`filter: blur`）动画开销大；`animated`（animate.css 子集）用于 Modal；`assets/styles` 内 keyframes 全局命名，Rhine 动画需自带前缀避免冲突。
- **歌词渲染**：`LyricPlayer.vue` 行高/滚动由 `useLyric` 计算，字体度量变化会影响当前行居中，Rhine 字号/字体需通过变量小幅调整或仅改颜色。
- **设置页结构**：`SettingList` 用 `route`/`appSetting` 驱动，子面板各自 `SettingItem` 栅格；`ThemeEditModal` 直接编辑 `--color-*` 键值（与 Rhine 变量互不干扰，但 Rhine 启用时应提示原生换色不生效）。
- **透明窗口背景**：`#root` 圆角 8px（非全屏），四周 8px 透明；`html/body` 背景透明或纯色由 `dt` 决定。Rhine 的“纸面”底色必须画在 `#container` 内部并保留 `border-radius`，否则四角会露出矩形。
- **全局字体**：`window.lxData` 提供系统字体列表（`get_system_fonts`），`appSetting['common.fontFamily']` 控制 `--font-family`；Rhine 的 MiSans 需要能覆盖 `--font-family`（仅当启用 Rhine）。

---

## 7. 关键文件索引（施工时优先查阅）

| 关注点 | 文件 |
|---|---|
| 入口/挂载 | `src/renderer/main.ts`、`src/renderer/App.vue`、`src/renderer/index.html` |
| 路由 | `src/renderer/router.ts`、`components/layout/View.vue` |
| 布局骨架 | `assets/styles/layout.less`、`components/layout/Aside/*`、`Toolbar/*`、`PlayBar/*`、`PlayDetail/*` |
| 主题 | `src/common/theme/{createThemes.js,utils.js,index.json}`、`assets/styles/{colors,variables,index}.less`、`store/utils.ts`、`store/index.ts`、`core/useApp/useEventListener.ts`、`src/main/modules/commonRenderers/*` |
| 虚拟列表 | `components/base/VirtualizedList.vue`、`components/base/MusicList.vue`、`material/OnlineList/index.vue` |
| 浮层 | `components/base/Menu.vue`、`Popup.vue`、`material/Modal.vue`、`plugins/Dialog/*`、`utils/compositions/useMenuLocation.js` |
| 播放详情/歌词 | `store/player/{state,action,lyric}.ts`、`components/layout/PlayDetail/*`、`core/useApp/usePlayer/*` |
| IPC | `utils/ipc.ts`、`src/common/ipcNames.ts`、`src/common/rendererIpc*` |
| 主窗口 | `src/main/modules/winMain/main.ts`（窗口参数、`webgl`）、`src/main/app.ts`（数据路径） |
| 构建 | `build-config/renderer/webpack.config.{base,dev,prod}.js`、`build-config/css-loader.config.js`、`postcss.config.js`、`package.json` |

---

## 8. 本轮基线验证记录

| 项 | 结果 |
|---|---|
| Node / npm / Git | v22.23.2 / 10.9.8 / 2.55.0.windows.5 |
| 依赖安装 | `npm install` 成功；`better-sqlite3` 原生模块构建成功；`electron` 43.8.13 二进制经 npmmirror 镜像手动安装成功 |
| `npm run dev` | 4 个入口编译成功；Electron 主窗口「LX Music」创建并响应（`Responding=True`） |
| 首次启动日志（非致命） | ① `SqliteError: unable to open database file (SQLITE_CANTOPEN)`：`db.ts` 首次 `fileMustExist:true` 打开失败后的**预期回退**，随即建库并打印 `db inited`，`LxDatas/lx.data.db` 已生成；② `Invalid header: Does not start with Cr24`：`electron-devtools-installer` 拉取 devtools 扩展失败（网络/镜像返回非 CRX），不影响运行 |
| 一键脚本 | `D:\综合\lx-music-rhine\启动LX开发预览.bat` |