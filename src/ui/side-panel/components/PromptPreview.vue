<script setup lang="ts">
import { usePromptsStore } from "@/stores/prompts.store"
import { useToast } from "@/composables/useToast"
import { computed, ref } from "vue"
import BaseButton from "@/ui/common/components/BaseButton.vue"
import CopyIcon from "@/ui/common/components/icons/CopyIcon.vue"
import CheckIcon from "@/ui/common/components/icons/CheckIcon.vue"

type PromptSection = "full" | "system" | "user"

const promptsStore = usePromptsStore()
const { success, error: showError } = useToast()
const prompt = computed(() => promptsStore.currentPrompt)

const showSystem = ref(false)
const copiedSection = ref<PromptSection | null>(null)
let copyResetTimer: ReturnType<typeof setTimeout> | null = null

async function copyToClipboard(text: string, section: PromptSection) {
  try {
    await navigator.clipboard.writeText(text)
    copiedSection.value = section
    success("Скопировано в буфер обмена")
    if (copyResetTimer) clearTimeout(copyResetTimer)
    copyResetTimer = setTimeout(() => {
      copiedSection.value = null
    }, 2000)
  } catch {
    showError("Не удалось скопировать в буфер обмена")
  }
}

async function copyFullPrompt() {
  if (!prompt.value) return
  const full = `=== SYSTEM PROMPT ===\n${prompt.value.systemPrompt}\n\n=== USER PROMPT ===\n${prompt.value.userPrompt}`
  await copyToClipboard(full, "full")
}

async function copySectionPrompt(section: Exclude<PromptSection, "full">) {
  if (!prompt.value) return
  const text =
    section === "system" ? prompt.value.systemPrompt : prompt.value.userPrompt
  await copyToClipboard(text, section)
}
</script>

<template>
  <div
    v-if="prompt"
    class="flex flex-col gap-2.5 animate-fade-in"
  >
    <!-- Header with actions -->
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <div
          class="w-1.5 h-4 rounded-full"
          :style="{
            backgroundColor:
              prompt.type === 'report'
                ? 'var(--primary)'
                : 'var(--accent)',
          }"
        />
        <h3 class="text-sm font-semibold">
          {{
            prompt.type === "report"
              ? "Промпт для отчета"
              : "Промпт для оценки"
          }}
        </h3>
      </div>
      <div class="flex gap-1.5">
        <BaseButton
          variant="primary"
          class="text-xs"
          @click="copyFullPrompt"
        >
          <CopyIcon
            v-if="copiedSection !== 'full'"
            class="w-3.5 h-3.5"
          />
          <CheckIcon
            v-else
            class="w-3.5 h-3.5"
          />
          {{ copiedSection === "full" ? "Скопировано" : "Копировать всё" }}
        </BaseButton>
        <BaseButton
          variant="outline"
          class="text-xs"
          @click="showSystem = !showSystem"
        >
          {{ showSystem ? "Скрыть system" : "Показать system" }}
        </BaseButton>
      </div>
    </div>

    <!-- System prompt -->
    <details
      v-if="showSystem"
      class="rounded-lg border overflow-hidden"
      style="border-color: var(--border)"
      open
    >
      <summary
        class="px-3 py-2 cursor-pointer text-sm font-medium flex items-center gap-2"
        style="
          background-color: color-mix(
            in srgb,
            var(--accent) 8%,
            transparent
          );
          color: var(--accent);
        "
      >
        System Prompt
        <button
          type="button"
          class="ml-auto p-1 rounded opacity-60 hover:opacity-100 transition-opacity"
          title="Копировать System Prompt"
          @click.stop="copySectionPrompt('system')"
        >
          <CheckIcon
            v-if="copiedSection === 'system'"
            class="w-3.5 h-3.5"
          />
          <CopyIcon
            v-else
            class="w-3.5 h-3.5"
          />
        </button>
      </summary>
      <div
        class="p-3 text-xs whitespace-pre-wrap leading-relaxed border-t max-h-64 overflow-y-auto font-mono"
        style="
          border-color: var(--border);
          color: var(--muted-foreground);
          background-color: var(--card);
        "
      >
        {{ prompt.systemPrompt }}
      </div>
    </details>

    <!-- User prompt -->
    <details
      class="rounded-lg border overflow-hidden"
      style="border-color: var(--border)"
      open
    >
      <summary
        class="px-3 py-2 cursor-pointer text-sm font-medium flex items-center gap-2"
        style="
          background-color: color-mix(
            in srgb,
            var(--primary) 8%,
            transparent
          );
          color: var(--primary);
        "
      >
        User Prompt
        <button
          type="button"
          class="ml-auto p-1 rounded opacity-60 hover:opacity-100 transition-opacity"
          title="Копировать User Prompt"
          @click.stop="copySectionPrompt('user')"
        >
          <CheckIcon
            v-if="copiedSection === 'user'"
            class="w-3.5 h-3.5"
          />
          <CopyIcon
            v-else
            class="w-3.5 h-3.5"
          />
        </button>
      </summary>
      <div
        class="p-3 text-xs whitespace-pre-wrap leading-relaxed border-t max-h-96 overflow-y-auto font-mono"
        style="
          border-color: var(--border);
          color: var(--muted-foreground);
          background-color: var(--card);
        "
      >
        {{ prompt.userPrompt }}
      </div>
    </details>
  </div>
</template>