<script setup lang="ts">
import { useId } from "vue"

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    label?: string
    disabled?: boolean
    id?: string
  }>(),
  {
    label: "",
    disabled: false,
    id: undefined,
  },
)

const inputId = props.id ?? useId()

const emit = defineEmits<{
  "update:modelValue": [value: boolean]
}>()

function onChange(event: Event) {
  const target = event.target as HTMLInputElement
  emit("update:modelValue", target.checked)
}
</script>

<template>
  <label class="flex items-center gap-3 cursor-pointer group">
    <div class="relative">
      <input
        :id="inputId"
        type="checkbox"
        class="sr-only peer"
        :checked="modelValue"
        :disabled="disabled"
        @change="onChange"
      />
      <div
        class="w-10 h-5.5 rounded-full transition-colors duration-200 peer-checked:bg-[var(--primary)]"
        style="background-color: var(--input)"
      />
      <div
        class="absolute left-0.5 top-0.5 w-4.5 h-4.5 bg-white rounded-full transition-transform duration-200 peer-checked:translate-x-[18px] shadow-sm"
      />
    </div>
    <span
      v-if="label"
      class="text-sm"
      style="color: var(--foreground)"
    >
      {{ label }}
    </span>
  </label>
</template>