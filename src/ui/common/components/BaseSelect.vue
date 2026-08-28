<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue"

export interface SelectOption {
  value: string | number
  label: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number | undefined
    options: SelectOption[]
    placeholder?: string
    disabled?: boolean
    error?: string | null
    id?: string
  }>(),
  {
    placeholder: "Выберите...",
    disabled: false,
    error: null,
    id: undefined,
  },
)

const emit = defineEmits<{
  "update:modelValue": [value: string | number | undefined]
}>()

const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

const isOpen = ref(false)
const query = ref("")
const highlightIndex = ref(-1)

const triggerId = props.id ?? useId()

const selectedOption = computed(
  () =>
    props.options.find((option) => option.value === props.modelValue) ?? null,
)
const displayLabel = computed(() => selectedOption.value?.label ?? "")

const filteredOptions = computed(() => {
  const search = query.value.trim().toLowerCase()
  if (!search) return props.options
  return props.options.filter((option) =>
    option.label.toLowerCase().includes(search),
  )
})

const triggerClasses = computed(() => {
  const base =
    "flex w-full items-center justify-between gap-2 px-3 py-2 border rounded-lg text-sm text-left transition-all duration-150 bg-[var(--card)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-offset-[var(--background)]"

  const errorClasses = props.error
    ? "border-[var(--destructive)] focus:ring-[var(--destructive)]"
    : "border-[var(--input)] focus:ring-[var(--ring)] focus:border-[var(--ring)]"

  const disabledClasses = props.disabled
    ? "opacity-50 cursor-not-allowed"
    : ""

  return `${base} ${errorClasses} ${disabledClasses}`
})

function open() {
  if (props.disabled) return
  isOpen.value = true
  highlightIndex.value = Math.max(
    0,
    filteredOptions.value.findIndex(
      (option) => option.value === props.modelValue,
    ),
  )
  nextTick(() => searchRef.value?.focus())
}

function close(restoreFocus = false) {
  isOpen.value = false
  if (restoreFocus) triggerRef.value?.focus()
}

function toggle() {
  if (isOpen.value) {
    close()
    return
  }
  open()
}

function select(option: SelectOption) {
  emit("update:modelValue", option.value)
  close(true)
}

function moveHighlight(delta: number) {
  const count = filteredOptions.value.length
  if (count === 0) return
  highlightIndex.value = (highlightIndex.value + delta + count) % count
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault()
    open()
  }
}

function onSearchKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown") {
    event.preventDefault()
    moveHighlight(1)
    return
  }
  if (event.key === "ArrowUp") {
    event.preventDefault()
    moveHighlight(-1)
    return
  }
  if (event.key === "Enter") {
    event.preventDefault()
    const option = filteredOptions.value[highlightIndex.value]
    if (option) select(option)
    return
  }
  if (event.key === "Escape") {
    event.preventDefault()
    close(true)
    return
  }
  if (event.key === "Tab") {
    close()
  }
}

function onDocumentMousedown(event: MouseEvent) {
  if (!rootRef.value?.contains(event.target as Node)) close()
}

watch(query, () => {
  highlightIndex.value = 0
})

watch(highlightIndex, async (index) => {
  if (!isOpen.value || index < 0) return
  await nextTick()
  listRef.value?.children[index]?.scrollIntoView({ block: "nearest" })
})

watch(isOpen, (open) => {
  if (open) {
    document.addEventListener("mousedown", onDocumentMousedown, true)
    return
  }
  document.removeEventListener("mousedown", onDocumentMousedown, true)
  query.value = ""
  highlightIndex.value = -1
})

onBeforeUnmount(() => {
  document.removeEventListener("mousedown", onDocumentMousedown, true)
})
</script>

<template>
  <div
    ref="rootRef"
    class="relative"
  >
    <button
      :id="triggerId"
      ref="triggerRef"
      :name="triggerId"
      type="button"
      :disabled="disabled"
      :class="triggerClasses"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      :aria-controls="`${triggerId}-listbox`"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span
        :class="displayLabel ? '' : 'text-[var(--muted-foreground)]'"
        class="truncate"
      >
        {{ displayLabel || placeholder }}
      </span>
      <svg
        class="w-4 h-4 shrink-0 transition-transform duration-150"
        :class="isOpen ? 'rotate-180' : ''"
        style="color: var(--muted-foreground)"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <div
      v-if="isOpen"
      class="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border animate-fade-in"
      style="
        background-color: var(--card);
        border-color: var(--border);
        box-shadow: var(--shadow-md);
      "
    >
      <div
        class="p-2 border-b"
        style="border-color: var(--border)"
      >
        <input
          ref="searchRef"
          v-model="query"
          type="text"
          placeholder="Поиск..."
          class="w-full px-2.5 py-1.5 border rounded-md text-sm bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
          style="border-color: var(--input)"
          @keydown="onSearchKeydown"
        >
      </div>
      <ul
        :id="`${triggerId}-listbox`"
        ref="listRef"
        role="listbox"
        class="max-h-60 overflow-y-auto py-1"
      >
        <li
          v-for="(option, index) in filteredOptions"
          :key="option.value"
          role="option"
          :aria-selected="option.value === modelValue"
          class="px-3 py-2 text-sm cursor-pointer truncate"
          :style="index === highlightIndex ? 'background-color: var(--muted)' : ''"
          @mousedown.prevent
          @click="select(option)"
          @mousemove="highlightIndex = index"
        >
          {{ option.label }}
        </li>
        <li
          v-if="filteredOptions.length === 0"
          class="px-3 py-2 text-sm"
          style="color: var(--muted-foreground)"
        >
          Ничего не найдено
        </li>
      </ul>
    </div>

    <p
      v-if="error"
      class="text-xs mt-1.5 flex items-center gap-1"
      style="color: var(--destructive)"
    >
      <svg
        class="w-3 h-3 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
        />
        <line
          x1="12"
          y1="8"
          x2="12"
          y2="12"
        />
        <line
          x1="12"
          y1="16"
          x2="12.01"
          y2="16"
        />
      </svg>
      {{ error }}
    </p>
  </div>
</template>