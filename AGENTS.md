# AGENTS.md — LX Music × RhineLabUI 重构项目宪法

本文件是 `feat/rhine-ui` 分支及其后续所有阶段的**最高约束**。任何设计、代码、构建改动与本文件冲突时，以本文件为准；确需突破某条红线，必须先由用户书面批准并在本文件「例外登记」中记录，不得自行放宽。

- 主仓库：`lx-music-desktop`（上游 `lyswhut/lx-music-desktop`，基线 `v2.12.7`）
- 只读参考库：`RhineLabUI`（`LBEILC/RhineLabUI`，**严禁修改其中任何文件**，只读其规范、源码与资产）
- 当前阶段：**Phase 3B（唯一持久 3D 主舞台循环阵列 + 1→2 级无缝镜头转场 + 专辑封面磨砂基板 + ARCHIVE INDEX 2D 曲库抽屉）**，Phase 3A 已验收并归档于 commit `ead6a51`。Phase 3B 范围内：`src/renderer/rhine/three/unifiedStage.ts` 唯一持久全屏 3D 舞台（`App.vue` 按需动态挂载）、`rhine/components/{RhineStage,RhineArchiveDrawer}.vue`、`rhine/{archiveData,stageState,stageBridge}.ts`、`RhinePlayDetail.vue` 共享舞台模式、`rhine/three/label.ts` `drawCoverSubstrate` 封面基板（同步 360° 查看器 `viewerStage.ts`）、`rhine.fixed2d` / `rhine.perf2d` 降级开关、`PlayProgress.vue` 单行时间。Phase 3B **仍冻结**：`base/{Menu,Popup}`、`material/Modal.vue`、`plugins/Dialog/`、`VirtualizedList.vue`、`src/main/`（E-001 单行除外）、`src/common/`、`core/`、`store/`、`event/`、`src/renderer-lyric/`。
- Phase 4（下轮）：待用户验收 Phase 3B 后下达（候选：精简 HUD 启动条、可选交互音效等）。
- 历史阶段：Phase 0 + Phase 1（建库、立规、架构测绘，commit `7a907da`）；Phase 2（2D 设计底座 + 主壳层，commit `6a7f0ac`）；Phase 3A（3D 底座 + 播放详情页高保真复刻 + 亮色默认，commit `ead6a51`）。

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
4. 构建与验证：`npm run dev` 拉起窗口验证；本轮已知环境：Node v22.23.2 / npm 10.9.8 / Electron 43.8.13；主窗口 `webPreferences.webgl` 已按 E-001 在 Phase 3A 改为 `true`（见例外登记）。
5. 不修改 `package-lock.json` 的运行期漂移；新增依赖必须说明理由并单独提交。
6. 提交信息使用中文或中英混合的 Conventional Commits（如 `feat(rhine): ...`、`docs(rhine): ...`）。

---

## 三、已拍板的产品决策（2026-12-27 Phase 1 验收会立，Phase 3A / 3B 修订）

| 编号 | 决策 | 内容与约束 |
| --- | --- | --- |
| A2（原 A1 升级，**已落地**） | 3D 使用范围 | 主界面 3D 透明档案盒循环阵列（Phase 3B 已落地：`RhineUnifiedStage` 单一持久场景 + 5 列 × 8 槽循环阵列 + 1→2 级卡片竖直升起镜头无缝转场）+ 播放详情页 3D 双环透明封套与 360° 拆解查看器（Phase 3A 已落地）；左侧封面基板大幅铺入专辑封面（磨砂 ↔ 清晰连续插值，360° 查看器「信息基板」层同步）；同时保留「纯 2D / 超级性能模式」与「固定 2D 曲库」一键降级；歌单 / 搜索 / 榜单仍保持高性能 2D 虚拟列表。 |
| B1 | WebGL 开关（**已落地**） | 见例外登记 E-001：`src/main/modules/winMain/main.ts` 仅 `webgl: false → true` 一行，已于 Phase 3A 落地。 |
| C1 | 启动动画 | 日常启动采用 ≤1.8s 的精简 HUD 启动条（Phase 5 实现）；完整开场动画放进设置中作为手动重播入口。 |
| D2（原 D1 修订） | 默认外观 | 默认启用**亮色**（暖灰白底 `#eae5e1`），对齐 RhineLabUI 图 1 / 图 3 招牌视觉；暗色模式保留一键切换并同样高标准实现。Phase 2 遗留的 `rhine.appearance` 旧值通过版本号一次性迁移到亮色默认，之后用户手动切换正常持久化。 |
| E1 | 皮肤开关 | Rhine 作为独立皮肤开关：`html[data-rhine="dark" \| "light"]`；关闭时移除该属性即 **100% 回到 LX 原版**（所有 Rhine 规则必须限定在 `html[data-rhine]` 下）；开启 Rhine 时在视觉上隐藏/屏蔽原生换色入口。 |
| — | 偏好存储 | 同意 `rhine.enabled`（`'1'` / `'0'`）、`rhine.appearance`（`'dark'` / `'light'`）、`rhine.perf2d`（纯 2D / 超级性能）、`rhine.fixed2d`（固定 2D 曲库）、`rhine.prefsVersion` 等莱茵专属偏好存入 `localStorage`，不触碰 `src/common/defaultSetting.ts` 与 `config_v2.json`；缺省回退为「开启 + 亮色」。首屏防闪烁由 `src/renderer/index.html` 内联脚本在渲染前挂载 `data-rhine`。 |
| — | 主舞台与 2D 抽屉（Phase 3B 落地） | 唯一持久全屏 3D 舞台 `RhineUnifiedStage` 由 `App.vue` 在 `html[data-rhine]` 且非纯 2D / 固定 2D 时动态挂载，整个窗口共享一个 WebGLRenderer / Scene / Camera；一级 5 列（试听与最近 / 我的收藏 / 推荐歌单 / 热门榜单 / 搜索档案）× 8 槽循环映射真实 LX 数据；`ARCHIVE INDEX` 抽屉（300ms 入场 / 200ms 退出）复用真实 `#left/#right` 壳层与全部既有 2D 路由，抽屉期间主舞台暂停；`/`、`←/→/↑/↓`、`Enter`、`Esc` 仅在 3D 阵列舞台且无输入焦点 / 菜单 / 弹窗 / 抽屉时接管；`blur` / `visibilitychange hidden` / 最小化 / 抽屉 / 360° 查看器 / 纯 2D / 固定 2D / 关闭 Rhine 时主舞台 rAF 必须暂停或销毁，关闭 Rhine 后零 WebGL 残留。 |
| — | 新增依赖（Phase 3A 批准） | `three`（`^0.183.0`）、`@types/three`、`@kitlangton/rolling-number`（`0.4.1`，需一并核对并移植 `RhineLabUI/scripts/patch-rolling-number.mjs` 的补丁与 MIT 许可声明）。 |

---

## 四、例外登记

> 任何突破红线的改动必须由用户批准后在此登记：日期 / 条款 / 文件 / 改动内容 / 批准方式。未登记即视为违规。

| 编号 | 登记日期 | 涉及条款 | 文件 | 改动内容 | 批准方式 / 状态 |
| --- | --- | --- | --- | --- | --- |
| E-001 | 2026-12-27 | 红线 1（核心业务零侵入：`src/main/`） | `src/main/modules/winMain/main.ts` | 主窗口 `webPreferences.webgl: false` → `true`（1 行），用于播放详情页 3D 透明封套 / 360° 查看器 | 用户 Phase 1 验收拍板 **B1** 书面批准、Phase 3A 指令要求立即落地；**已落地（2026-12-27，Phase 3A）**，严格限定该 1 行 |

_除上表外暂无其他例外。_