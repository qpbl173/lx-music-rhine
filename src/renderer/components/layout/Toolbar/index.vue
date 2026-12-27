<template>
  <div :class="[$style.toolbar, { [$style.fullscreen]: isFullscreen }, appSetting['common.controlBtnPosition'] == 'left' ? $style.controlBtnLeft : $style.controlBtnRight]">
    <SearchInput />
    <RhineControls />
    <div v-if="appSetting['common.controlBtnPosition'] == 'left'" :class="$style.logo">L X</div>
    <ControlBtns v-else />
  </div>
</template>

<script setup>
import { isFullscreen } from '@renderer/store'
import { appSetting } from '@renderer/store/setting'
import ControlBtns from './ControlBtns.vue'
import SearchInput from './SearchInput.vue'
import RhineControls from '@renderer/rhine/components/RhineControls.vue'

</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.toolbar {
  display: flex;
  height: @height-toolbar;
  align-items: center;
  justify-content: space-between;
  padding-left: 15px;
  -webkit-app-region: drag;
  z-index: 2;

  &.fullscreen {
    -webkit-app-region: no-drag;
    .logo {
      display: none;
    }
  }

  &.controlBtnLeft {
    .control {
      display: none;
    }
  }
  &.controlBtnRight {
    justify-content: space-between;
  }
}

.logo {
  box-sizing: border-box;
  padding: 0 @height-toolbar * .4;
  height: @height-toolbar;
  color: var(--color-primary);
  flex: none;
  text-align: center;
  line-height: @height-toolbar;
  font-weight: bold;
  // -webkit-app-region: no-drag;
}

/* ---------- Rhine skin: terminal status bar (scoped; off = untouched) ---------- */
:global(html[data-rhine]) .toolbar {
  position: relative;
  padding-left: 16px;
  gap: 10px;
  &::before {
    content: '';
    flex: none;
    width: 5px;
    height: 5px;
    background: var(--rhine-accent);
    margin-right: 2px;
  }
}
:global(html[data-rhine]) .logo {
  display: flex;
  align-items: center;
  height: @height-toolbar;
  padding: 0 16px;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 2.4px;
}

</style>
