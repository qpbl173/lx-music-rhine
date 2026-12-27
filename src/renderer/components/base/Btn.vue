<template>
  <button
    :class="[$style.btn, {[$style.min]: min}, {[$style.outline]: outline}]"
    tabindex="0"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<script>
export default {
  props: {
    min: {
      type: Boolean,
    },
    outline: {
      type: Boolean,
      default: false,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  },
}
</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.btn {
  display: inline-block;
  border: none;
  border-radius: @form-radius;
  cursor: pointer;
  padding: 8px 15px;
  color: var(--color-button-font);
  outline: none;
  transition: background-color 0.2s ease;
  background-color: var(--color-button-background);
  font-size: 14px;
  &[disabled] {
    opacity: .4;
    cursor: default;
  }

  &.outline {
    background-color: transparent;
  }

  &:hover {
    background-color: var(--color-button-background-hover);
  }
  &:active {
    background-color: var(--color-button-background-active);
  }
}

.min {
  padding: 3px 8px;
  font-size: 12px;
}

/* ---------- Rhine skin (scoped; off = untouched) ---------- */
:global(html[data-rhine]) .btn {
  position: relative;
  border: 1px solid var(--rhine-line);
  border-radius: 0;
  padding: var(--rhine-gap-2) var(--rhine-gap-4);
  color: var(--rhine-ink);
  background-color: transparent;
  font-family: var(--rhine-font);
  font-size: 13px;
  letter-spacing: .04em;
  transition: border-color .2s ease, background-color .2s ease, color .2s ease;
  &:hover {
    border-color: var(--rhine-accent);
    background-color: var(--rhine-accent-soft);
    color: var(--rhine-accent);
  }
  &:active {
    background-color: var(--rhine-accent-deep);
    color: var(--rhine-ink);
  }
  &.outline {
    border-color: var(--rhine-accent);
    color: var(--rhine-accent);
    background-color: transparent;
    &:hover {
      background-color: var(--rhine-accent-soft);
    }
  }
  &[disabled] {
    opacity: .38;
  }
}
:global(html[data-rhine]) .min {
  padding: var(--rhine-gap-1) var(--rhine-gap-2);
  font-size: 12px;
}

</style>
