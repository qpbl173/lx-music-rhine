<template>
  <div :class="[$style.toolbar, { [$style.fullscreen]: isFullscreen }, appSetting['common.controlBtnPosition'] == 'left' ? $style.controlBtnLeft : $style.controlBtnRight]">
    <div v-if="rhineState.enabled" :class="$style.rhineBrand" data-rhine-part="brand" aria-hidden="true">
      <span :class="$style.rhineMark">R/L</span>
      <span :class="$style.rhineBrandCopy">
        <b>RHINE LAB</b>
        <i>SYNTHESIZE INFORMATION</i>
      </span>
    </div>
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
import { rhineState } from '@renderer/rhine/theme'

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
  justify-content: flex-start;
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
  display: none;
}

/* Rhine Lab brand lockup (visible only while Rhine is on; drag area preserved) */
.rhineBrand {
  -webkit-app-region: drag;
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
  height: 100%;
  padding-right: 6px;
  margin-right: auto;
  user-select: none;
  pointer-events: none;
}
.rhineMark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  background: var(--rhine-ink);
  color: var(--rhine-paper);
  font-family: var(--rhine-font);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: .2px;
  line-height: 1;
}
.rhineBrandCopy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  line-height: 1;
  b {
    color: var(--rhine-ink);
    font-family: var(--rhine-font);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 1.9px;
    white-space: nowrap;
  }
  i {
    color: var(--rhine-muted);
    font-family: var(--rhine-font);
    font-size: 7px;
    font-style: normal;
    font-weight: 500;
    letter-spacing: 1.1px;
    white-space: nowrap;
  }
}
@media (max-width: 1100px), (max-height: 650px) {
  .rhineBrandCopy i { display: none; }
  .rhineBrand { padding-right: 0; }
}
@media (max-width: 900px), (max-height: 600px) {
  .rhineBrandCopy { display: none; }
}

</style>
