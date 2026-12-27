<template>
  <div :class="$style.content" @click="handleShowPopup" @mouseenter="handlMsEnter" @mouseleave="handlMsLeave">
    <div ref="dom_btn" :class="$style.timeContent">
      <template v-if="rhineState.enabled">
        <RhineNumber class="rhine-time" :value="nowPlayTimeStr" :duration="420" />
        <span :class="$style.timeSep">/</span>
        <RhineNumber class="rhine-time" :value="maxPlayTimeStr" :duration="420" />
      </template>
      <template v-else>
        <span>{{ nowPlayTimeStr }}</span>
        <span style="margin: 0 1px;">/</span>
        <span>{{ maxPlayTimeStr }}</span>
      </template>
      <div :class="$style.progress">
        <div :class="[$style.progressBar, {[$style.barTransition]: isActiveTransition}]" :style="{ transform: `scaleX(${progress || 0})` }" @transitionend="handleTransitionEnd" />
      </div>
      <base-popup v-model:visible="visible" :btn-el="dom_btn" @mouseenter="handlMsEnter" @mouseleave="handlMsLeave" @transitionend="handleTranEnd">
        <div :class="$style.popupProgress">
          <common-progress-bar v-if="visibleProgress" :progress="progress" :handle-transition-end="handleTransitionEnd" :is-active-transition="isActiveTransition" />
        </div>
      </base-popup>
    </div>
  </div>
</template>

<script>
import { ref } from '@common/utils/vueTools'
import usePlayProgress from '@renderer/utils/compositions/usePlayProgress'
import RhineNumber from '@renderer/rhine/components/RhineNumber.vue'
import { rhineState } from '@renderer/rhine/theme'
import { isShowPlayerDetail } from '@renderer/store/player/state'

export default {
  components: { RhineNumber },
  setup() {
    const visible = ref(false)
    const visibleProgress = ref(false)
    const dom_btn = ref(null)

    const handleShowPopup = (evt) => {
      if (visible.value) {
        evt.stopPropagation()
        handlMsLeave()
      } else handlMsEnter()
    }
    const {
      nowPlayTimeStr,
      maxPlayTimeStr,
      progress,
      isActiveTransition,
      handleTransitionEnd,
    } = usePlayProgress()

    let timeout = null
    const handlMsEnter = () => {
      if (timeout) {
        clearTimeout(timeout)
        timeout = null
      }
      if (visible.value) return
      timeout = setTimeout(() => {
        visible.value = true
        visibleProgress.value = true
      }, 100)
    }
    const handlMsLeave = () => {
      if (timeout) {
        clearTimeout(timeout)
        timeout = null
      }
      if (!visible.value) return
      timeout = setTimeout(() => {
        timeout = null
        visible.value = false
      }, 100)
    }
    const handleTranEnd = () => {
      if (visible.value) return
      visibleProgress.value = false
    }

    // onMounted(() => {
    //   visible.value = true
    //   requestAnimationFrame(() => {
    //     visible.value = false
    //   })
    // })

    return {
      visible,
      visibleProgress,
      dom_btn,
      handleShowPopup,
      nowPlayTimeStr,
      maxPlayTimeStr,
      progress,
      isActiveTransition,
      handleTransitionEnd,
      handlMsLeave,
      handlMsEnter,
      handleTranEnd,
      isShowPlayerDetail,
      rhineState,
    }
  },
}

</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';
// .content {
//   flex: none;
//   position: relative;
//   // display: inline-block;
//   padding: 5px 0;
//   color: var(--color-300);
//   font-size: 13px;
//   cursor: pointer;
//   transition: opacity @transition-fast;

//   &:hover {
//     opacity: .7;
//   }
// }
.content {
  flex: none;
  position: relative;
  padding: 15px 0;
  &:hover {
    .progress {
      opacity: 1;
    }
  }
}
.timeContent {
  // width: 30%;
  position: relative;
  // flex: none;
  color: var(--color-550);
  font-size: 13px;
  // padding-left: 10px;
  // display: flex;
  // flex-flow: column nowrap;
  // align-items: center;
  padding-bottom: 3px;
}

.progress {
  position: absolute;
  top: 100%;
  left: 0;
  width: 100%;
  flex: auto;
  margin-top: 2px;
  // width: 160px;
  // position: relative;
  // padding-bottom: 6px;
  // margin: 0 8px;
  height: 2px;
  opacity: .24;
  overflow: hidden;
  transition: @transition-normal;
  transition-property: background-color, opacity;
  background-color: var(--color-primary-light-100-alpha-800);

  .progressBar {
    height: 100%;
    width: 100%;
    // position: absolute;
    background-color: var(--color-primary-light-100-alpha-400);
    // left: 0;
    // top: 0;
    transform-origin: 0;
    will-change: transform;
  }

  .barTransition {
    transition-property: transform;
    transition-timing-function: ease-out;
    transition-duration: 0.2s;
  }
}

.popupProgress {
  position: relative;
  width: 300px;
  height: 15px;
  box-sizing: border-box;
  padding: 5px 0;
  margin: 0 5px;
}

/* ---------- Rhine skin: 2px hairline progress (scoped; off = untouched) ---------- */
:global(html[data-rhine]) .timeContent {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  color: var(--rhine-muted);
  font-family: var(--rhine-font);
  font-size: 12px;
  line-height: 1;
  letter-spacing: 0;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  > * {
    flex: none;
  }
  :global(.rhine-time),
  > span {
    display: inline-block;
    flex: none;
    white-space: nowrap;
    line-height: 1;
  }
}
:global(html[data-rhine]) .timeSep {
  margin: 0 4px;
  opacity: .55;
  white-space: nowrap;
}
:global(html[data-rhine]) .content {
  &:hover .progress {
    opacity: 1;
  }
}
:global(html[data-rhine]) .progress {
  height: 2px;
  opacity: 1;
  background-color: var(--rhine-line-soft);
  .progressBar {
    background-color: var(--rhine-accent);
  }
}

</style>
