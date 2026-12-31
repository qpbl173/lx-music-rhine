# THIRD-PARTY NOTICES

This project (**LX Music · Rhine Edition**) is distributed under the **Apache License 2.0** (see [LICENSE](./LICENSE)), inherited from the upstream project `lyswhut/lx-music-desktop`.

Below are the third-party components, assets, fonts, and design references incorporated into or adapted by this project, together with their respective copyright notices and licenses.

---

## 1. LX Music Desktop (`lyswhut/lx-music-desktop`)

- **Role**: Upstream core application (Electron shell, audio player engine, playlist/search/sync/settings infrastructure, base version `v2.12.7`).
- **Source**: https://github.com/lyswhut/lx-music-desktop
- **License**: Apache License 2.0 (see [LICENSE](./LICENSE)).

---

## 2. RhineLabUI (`LBEILC/RhineLabUI`)

- **Role**: Design specification, 3D archival cassette model asset (`archive-cassette.glb`), loop/motion constants, optical shader pipeline, shared-depth SSAO/Bokeh design, and Web Audio glass SFX synthesis reference.
- **Source**: https://github.com/LBEILC/RhineLabUI
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 LBEILC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Additional Attribution (`PR15-ATTRIBUTION.md`)

> Source: https://github.com/LBEILC/RhineLabUI/pull/15 at `257e939a43460332c836498529de003eb54dbe26`.
>
> Original visuals, scenes, models, animations and original ambient audio: **LBEILC / RhineLabUI**.
> PR contributor: **PacificSauryMan**. DSH adaptation, performance optimizations and PR preparation assisted by **OpenAI Codex**, as credited in the original PR.
>
> Adapted areas include frame-local waveform memoization, coalesced uncaptured hover picking, removal of unused AO depth attachments, visible draw coverage with independent offscreen shadow coverage, and shadow reuse. Source code retains the MIT license.

*(Note: Ambient BGM / background music from RhineLabUI is intentionally excluded from this project.)*

---

## 3. MiSans Font

- **Role**: Split webfonts used in the Rhine Lab UI layer.
- **Copyright**: Copyright © 2020-2025 Beijing Xiaomi Mobile Software Co.,Ltd. All Rights Reserved.
- **Official source**: https://hyperos.mi.com/font/download
- **Webfont packaging**: `misans-webfont@4.3.1` (font Version 4.003) — https://github.com/mobeicanyue/misans-webfont
- **Notice & License**: Retained verbatim in [`src/renderer/rhine/fonts/NOTICE.txt`](./src/renderer/rhine/fonts/NOTICE.txt) and [`src/renderer/rhine/fonts/MiSans-license.pdf`](./src/renderer/rhine/fonts/MiSans-license.pdf).

---

## 4. `@kitlangton/rolling-number`

- **Role**: Rolling number animation component used for Rhine Lab index counters.
- **Source**: https://www.npmjs.com/package/@kitlangton/rolling-number
- **License**: MIT License (retained in [`src/renderer/rhine/licenses/rolling-number.txt`](./src/renderer/rhine/licenses/rolling-number.txt))

```text
MIT License

Copyright (c) 2026 Kit Langton

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 5. Core Open-Source Libraries

- **Three.js** — MIT License (https://threejs.org/)
- **Vue 3 / Vue Router** — MIT License (https://vuejs.org/)
- **Electron** — MIT License (https://www.electronjs.org/)
- Other runtime and build dependencies retain their respective upstream licenses in `package.json`.

---

## 6. Non-Commercial & Unofficial Disclaimer

Visual inspiration pays tribute to the *Arknights* (*明日方舟*) special video *"Rhine Lab: Access"* (「莱茵生命：访问」).

This project is an **unofficial, non-commercial** frontend redesign and open-source learning project. It is **not affiliated with, endorsed by, or sponsored by** Hypergryph (鹰角网络) or the official LX Music project.
