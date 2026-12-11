<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  label: string
  active?: boolean
  danger?: boolean
  size?: 'small' | 'medium'
}>(), {
  active: false,
  danger: false,
  size: 'medium',
})

const classes = computed(() => [
  'icon-button',
  `icon-button--${props.size}`,
  { 'is-active': props.active, 'is-danger': props.danger },
])
</script>

<template>
  <button
    type="button"
    :class="classes"
    :aria-label="label"
    :aria-pressed="active || undefined"
    :title="label"
  >
    <slot />
  </button>
</template>
