<template lang="pug">
dt#about {{ rhineState.enabled ? '致谢' : $t('setting__about') }}
dd
  template(v-if="rhineState.enabled")
    .rhine-credits
      section.rhine-credits__section
        h3 01 / 核心底座致谢
        p.small
          | 本项目基于开源音乐播放器&nbsp;
          strong LX Music（洛雪音乐助手）
          | &nbsp;构建，由衷感谢作者&nbsp;
          strong 落雪无痕
          | &nbsp;及所有贡献者长期维护的音频播放、歌词同步、歌单管理与自定义音源底座。
        .p.small
          | 开源地址：
          span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop#readme')") https://github.com/lyswhut/lx-music-desktop
        .p.small
          | 最新版下载：
          span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop/releases')") GitHub Releases
        .p.small
          | 常见问题：
          span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://lyswhut.github.io/lx-music-doc/desktop/faq')") 桌面版常见问题
          | &nbsp;&nbsp;/&nbsp;&nbsp;
          span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop/issues?q=is%3Aissue+')") 提交 Issue
        .p.small
          | 你已签署本软件的&nbsp;
          base-btn(min @click="handleShowPact") 许可协议
          | ，协议在线版本位于&nbsp;
          strong.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop#%E9%A1%B9%E7%9B%AE%E5%8D%8F%E8%AE%AE')") 这里
          | 。
      section.rhine-credits__section
        h3 02 / 视觉与前端重构致谢
        ul.rhine-credits__list
          li
            strong LBEILC / RhineLabUI（MIT License）
            span — 三维莱茵生命档案终端设计规范、档案盒 GLB 模型与光学/解密动效算法参考。
          li
            strong 《明日方舟》莱茵生命终端美学
            span — 暖灰纸面印刷排版、单色 + 琥珀点缀与档案编号语言灵感来源。
          li
            strong MiSans（小米免费商用许可）
            span — 界面中文与等宽数字字体（按 Unicode Range 分片按需加载）。
          li
            strong @kitlangton/rolling-number（MIT）
            span — 滚动数字与滚动时钟动效核心组件。
          li
            strong Three.js / Vue 3 / Electron 开源社区
            span — 驱动实时 WebGL 透射渲染、响应视图与跨平台桌面运行时。
  template(v-else)
    .p.small
      | 本软件完全免费，代码已开源。开源地址：
      span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop#readme')") https://github.com/lyswhut/lx-music-desktop
    .p.small
      | 最新版下载地址：
      span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop/releases')") GitHub Releases
    .p.small
      | 软件的常见问题可转至：
      span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://lyswhut.github.io/lx-music-doc/desktop/faq')") 桌面版常见问题
    .p.small
      strong 本软件没有客服
      | ，但我们整理了一些常见的使用问题。
      strong 仔细、仔细、仔细
      | 地阅读常见问题后，
    .p.small
      | 仍有问题可到&nbsp;GitHub&nbsp;
      span.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop/issues?q=is%3Aissue+')") 提交&nbsp;Issue
      | 。
    br
    .p.small 由于软件开发的初衷仅是为了对新技术的学习与研究，因此软件直至停止维护都将会一直保持纯净。
    .p.small
      | 目前本项目的原始发布地址
      strong 只有&nbsp;GitHub
      | ，其他渠道均为第三方转载发布，可信度请自行鉴别。
    .p.small
      strong 本项目没有微信公众号之类的所谓「官方账号」，谨防被骗！

    .p.small
      | 你已签署本软件的
      base-btn(min @click="handleShowPact") 许可协议
      | ，协议的在线版本在
      strong.hover.underline(:aria-label="$t('setting__click_open')" @click="openUrl('https://github.com/lyswhut/lx-music-desktop#%E9%A1%B9%E7%9B%AE%E5%8D%8F%E8%AE%AE')") 这里
      | 。
    br

    .p.small
      | By:&nbsp;
      strong 落雪无痕
</template>

<script>
import { isShowPact } from '@renderer/store'
import { openUrl, clipboardWriteText } from '@common/utils/electron'
import { rhineState } from '@renderer/rhine/theme'

export default {
  name: 'SettingAbout',
  setup() {
    const handleShowPact = () => {
      isShowPact.value = true
    }
    return {
      rhineState,
      openUrl,
      clipboardWriteText,
      handleShowPact,
    }
  },
}
</script>

<style lang="less">
.rhine-credits {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 6px 2px 16px;
}
.rhine-credits__section {
  border-top: 1px solid rgba(127, 127, 127, .28);
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  h3 {
    margin: 0 0 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .14em;
    opacity: .72;
  }
}
.rhine-credits__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  li {
    font-size: 12.5px;
    line-height: 1.45;
    padding-left: 10px;
    border-left: 2px solid var(--rhine-accent, #9b7247);
    span { opacity: .78; }
  }
}
</style>
