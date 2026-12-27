<template>
  <div :class="[$style.aside, { [$style.fullscreen]: isFullscreen }]">
    <ControlBtns v-if="appSetting['common.controlBtnPosition'] == 'left'" />
    <div v-else :class="$style.logo">L X</div>
    <NavBar />
  </div>
</template>

<script setup>
import { isFullscreen } from '@renderer/store'
import { appSetting } from '@renderer/store/setting'

import ControlBtns from './ControlBtns.vue'
import NavBar from './NavBar.vue'

</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.aside {
  // box-shadow: 0 0 5px rgba(0, 0, 0, .3);
  transition: @transition-normal;
  transition-property: background-color;
  // background-color: @color-theme-sidebar;
  // background-color: @color-aside-background;
  // border-right: 2px solid var(--color-primary);
  -webkit-app-region: drag;
  -webkit-user-select: none;
  display: flex;
  flex-flow: column nowrap;

  &.fullscreen {
    -webkit-app-region: no-drag;
    .logo {
      display: none;
    }
  }
}

.logo {
  box-sizing: border-box;
  padding: 0 13%;
  height: 50px;
  color: var(--color-nav-font);
  opacity: .8;
  flex: none;
  text-align: center;
  line-height: 50px;
  font-weight: bold;
  // -webkit-app-region: no-drag;
}

/* ---------- Rhine skin (scoped; off = untouched) ---------- */
:global(html[data-rhine]) .aside {
  background: transparent;
}
:global(html[data-rhine]) .logo {
  position: relative;
  height: var(--rhine-toolbar-h);
  line-height: var(--rhine-toolbar-h);
  padding: 0;
  opacity: 1;
  font-family: var(--rhine-font);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 2.4px;
  color: var(--rhine-ink);
  border-bottom: 1px solid var(--rhine-line);
  box-sizing: border-box;
  user-select: none;
  &::before {
    content: '';
    display: inline-block;
    width: 5px;
    height: 5px;
    margin-right: 6px;
    vertical-align: middle;
    background: var(--rhine-accent);
  }
  &::after {
    content: '';
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 100%;
    height: 1px;
    background: linear-gradient(to right, var(--rhine-line) 0 60%, transparent 60%);
    opacity: 0;
  }
}

</style>
