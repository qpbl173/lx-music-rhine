# AGENTS.md — LX Music × RhineLabUI 重构项目宪法

本文件是 `feat/rhine-ui` 分支及其后续所有阶段的**最高约束**。任何设计、代码、构建改动与本文件冲突时，以本文件为准；确需突破某条红线，必须先由用户书面批准并在本文件「例外登记」中记录，不得自行放宽。

- 主仓库：`lx-music-desktop`（上游 `lyswhut/lx-music-desktop`，基线 `v2.12.7`）
- 只读参考库：`RhineLabUI`（`LBEILC/RhineLabUI`，**严禁修改其中任何文件**，只读其规范、源码与资产）
- 本轮范围：Phase 0 + Phase 1（建库、立规、架构测绘）。**禁止修改 `src/` 下任何源码**（含 `src/renderer/`）。

---

## 一、红线（不可违反）

### 1. 核心业务零侵入
严禁修改 `src/main/`、`src/common/`、Electron IPC 通信协议（`src/common/ipcNames.ts`、`src/common/rendererIpc*`、各 `utils/ipc.ts` 通道语义）、自定义音乐源沙箱（`src/main/modules/userApi`）、音频播放核心（`src/renderer/core/player`、`plugins/player`）、歌词同步引擎（`core/useApp/usePlayer/useLyric*`、`renderer-lyric`）、Open API（`src/main/modules/openApi`、`core/useApp/useOpenAPI.ts`）、数据同步服务（`src/main/modules/sync`、`core/useApp/useSync.ts`）。

- 渲染层只允许**消费**既有 `src/renderer/utils/ipc.ts` 导出的函数与 `@common/*` 常量；不得新增、改名、删除 IPC 通道，不得改变其入参/返回结构。
- 视图层改造必须保留既有页面路由表（`src/renderer/router.ts` 的 path/name/meta）与 `window.lxData` / `window.app_event` / `window.key_event` 的对外形状。

### 2. 数据与配置完全兼容
严禁更改 `%APPDATA%/lx-music-desktop`（`LxDatas/`、`config_v2.json` 等）的存储结构、歌单/列表格式（`LX.Music.MusicInfo`、`LX.List.*`）及既有设置项键名（`src/common/defaultSetting.ts`）。新增的 Rhine 偏好必须使用**新键名**（建议 `rhine.*` 前缀）并具备缺省回退；旧版本配置在新代码下必须可读，新代码写出的配置不得让旧逻辑崩溃。

### 3. 音频隔离
彻底剥离 `RhineLabUI` 的背景音乐（BGM，`public/audio` 中的「观测室」三轨循环配乐及其播放逻辑）。交互音效（玻璃点击、逐字输入、切档余音等）**仅可作为可选功能移植**，必须：
- 提供独立开关（默认关）与独立音量控制；
- 只走 Web Audio 独立 Gain 节点，严禁接入 `core/player` 的音频图、`AudioContext` 输出通道、`HTMLAudioElement` 歌曲流或音效插件链（`SoundEffectBtn`）；
- 任何时候不得触发/改变歌曲播放状态、进度或音量。

### 4. 3D 渲染可控可降级
- Three.js 只作为**独立按需挂载模块**（动态 `import()`，禁止进入首屏主 chunk），以容器组件形式挂载在 `src/renderer/rhine/3d/` 内。
- 窗口失焦（`blur`）、最小化、隐藏到托盘（主进程 `main_window_hide` 事件）、`document.visibilitychange` 为 hidden、或切出 3D 视图时，**必须暂停 WebGL 渲染循环**（取消 rAF/停止时钟，不得空转渲染）。
- 必须提供「纯 2D / 超级性能模式」一键降级开关：开启后不创建、或立即 `dispose` WebGLRenderer/几何/材质/贴图/渲染目标并释放上下文，界面以纯 DOM/CSS 完整可用。
- 监听 `webglcontextlost`：`preventDefault()` 后自动回退到 2D 视图，给出非阻塞提示，不崩溃、不白屏。
- 画质参数与 `RhineLabUI` 的四档预设 + 9 项自定义参数对齐（见 `docs/RHINE_DESIGN_SPEC.md`），但默认档位需适配桌面端性能（建议默认「原始/中」）。

### 5. 目录隔离
所有莱茵风格设计 Token、通用 2D 组件、动效工具与 Three.js 封装统一放入新增目录 **`src/renderer/rhine/`**，最小化对原文件的侵入。

- 建议子结构：`rhine/tokens/`（CSS 变量与亮暗映射）、`rhine/fonts/`、`rhine/components/`（通用 2D 组件）、`rhine/motion/`（滚动数字/文字、对角解密揭示、主题波、弹簧）、`rhine/three/`（场景、材质、Shader、GLB 加载、渲染循环控制、降级）、`rhine/assets/`（仅允许放经确认可复用且许可清晰的资产）。
- `src/renderer/rhine/` 之外的改动仅限：样式接入点（`App.vue`、`main.ts`、`index.html`）、构建配置（`build-config/renderer/*`）、以及需要套皮的既有组件模板/样式的**最小替换**。禁止把 Three.js / Rhine 逻辑写进 `core/`、`store/`、`event/`、`utils/`。
- 从 `RhineLabUI` 复制任何源码、Shader、GLB、字体、音频前，必须核对 `RhineLabUI` 的许可与署名要求（`LICENSE`、`PR15-ATTRIBUTION.md`、`public/fonts/NOTICE.txt`、`MiSans-license.pdf`、`rolling-number` 的 MIT 文本），并在 `docs/RHINE_DESIGN_SPEC.md` 的资产清单登记来源。

### 6. 桌面端交互底线
- 保留 Electron 无边框窗口的 `-webkit-app-region: drag / no-drag` 拖拽与点击区域：现有拖拽区（`Aside/index.vue`、`Toolbar/index.vue`、`PlayDetail/ControlBtnsLeftHeader.vue`、`ControlBtnsRightHeader.vue`）在新皮肤下必须继续可拖；拖拽区内所有按钮、输入框、链接必须 `no-drag`；不得用覆盖层、伪元素或 `pointer-events` 遮蔽拖拽区与窗口控制按钮。
- 保留原有列表虚拟滚动性能：不得替换 `components/base/VirtualizedList.vue` 的固定行高 + 绝对定位 + 窗口切片机制，不得在列表行内新增会触发全量重排的布局/滤镜（`backdrop-filter`、大面积 `filter`、`box-shadow` 动画禁止用于 `.list-item`）。
- `RhineLabUI` 的快捷键（`/`、`Esc`、方向键、`Enter`、`Home` 等）不得覆盖 `lx-music` 原有播控快捷键与本地快捷键处理链路（`event/keyEvent.ts`、`utils/keyBind.ts`、`window.lx.appHotKeyConfig`）。Rhine 的键位只允许在**无输入焦点、且不在播放详情/弹窗**时作为可选增强，并且必须让位于既有热键。
- 保留既有弹窗/菜单的挂载点约定：`Menu.vue`、`Popup.vue`、`material/Modal.vue`、`plugins/Dialog` 均 teleport 到 `#root` 并依赖 `window.lx.rootOffset`（透明窗口 8px 边距）定位；不得给 `#root`、`#container` 添加 `transform`/`filter`/`perspective`/`contain: paint` 等会改变 `offsetParent` 或创建包含块的属性。

---

## 二、工作方式

1. 修改前先读 `docs/LX_UI_MAP.md`（现有前端地图与高风险清单）与 `docs/RHINE_DESIGN_SPEC.md`（设计 Token 与映射规范）。
2. 每阶段只做已批准范围内的改动；阶段结束提交前自查上述 6 条红线。
3. `RhineLabUI/` 永远只读；禁止在其中执行安装、构建、写入。
4. 构建与验证：`npm run dev` 拉起窗口验证；本轮已知环境：Node v22.23.2 / npm 10.9.8 / Electron 43.8.13，主窗口 `webPreferences.webgl: false`（见 `docs/LX_UI_MAP.md` 风险 R0）。
5. 不修改 `package-lock.json` 的运行期漂移；新增依赖必须说明理由并单独提交。
6. 提交信息使用中文或中英混合的 Conventional Commits（如 `feat(rhine): ...`、`docs(rhine): ...`）。

---

## 三、例外登记（初始为空）

> 任何突破红线的改动必须由用户批准后在此登记：日期 / 条款 / 文件 / 改动内容 / 批准方式。未登记即视为违规。

_（暂无）_