<script setup lang="ts">
import { useTaskStore } from "@/stores/task.store"
import { downloadTimeEntriesCsv } from "@/utils/csv"
import { buildTaskMarkdown, downloadTaskArchive } from "@/utils/export"
import { useToast } from "@/composables/useToast"
import { computed, ref } from "vue"
import CopyIcon from "@/ui/common/components/icons/CopyIcon.vue"
import DownloadIcon from "@/ui/common/components/icons/DownloadIcon.vue"

const taskStore = useTaskStore()
const { success, error: showError } = useToast()
const task = computed(() => taskStore.currentTask)
const hasTimeEntries = computed(() => (task.value?.timeEntries?.length ?? 0) > 0)
const isExporting = ref(false)

async function copyAll() {
  if (!task.value) return
  try {
    await navigator.clipboard.writeText(buildTaskMarkdown(task.value))
    success("Скопировано в буфер обмена")
  } catch {
    showError("Не удалось скопировать в буфер обмена")
  }
}

async function downloadArchive() {
  if (!task.value || isExporting.value) return
  isExporting.value = true
  try {
    const failures = await downloadTaskArchive(task.value)
    if (failures > 0) {
      showError(
        `Архив сохранён, но есть проблемы (${failures}) — секция «Не удалось скачать» в md`,
      )
    } else {
      success("Архив задачи сохранён в загрузки")
    }
  } catch {
    showError("Не удалось собрать архив задачи")
  } finally {
    isExporting.value = false
  }
}

function downloadCsv() {
  if (!task.value) return
  try {
    downloadTimeEntriesCsv(task.value)
    success("CSV сохранён в загрузки")
  } catch {
    showError("Не удалось скачать CSV")
  }
}
</script>

<template>
  <div
    v-if="task"
    class="flex flex-col gap-2 animate-fade-in"
  >
    <!-- Task title card -->
    <div
      class="p-3 rounded-lg border"
      style="
        background-color: var(--card);
        border-color: var(--border);
        box-shadow: var(--shadow-sm);
      "
    >
      <div class="flex items-start gap-2">
        <div class="flex-1 min-w-0">
          <h3 class="font-semibold text-sm leading-snug">
            {{ task.taskTitle }}
          </h3>
          <p
            class="text-xs mt-1 font-mono"
            style="color: var(--muted-foreground)"
          >
            #{{ task.taskId || "N/A" }}
          </p>
        </div>
        <div class="flex gap-0.5 shrink-0">
          <button
            type="button"
            class="p-1 rounded opacity-60 hover:opacity-100 transition-opacity disabled:opacity-30"
            style="color: var(--muted-foreground)"
            title="Копировать всё (Markdown без промптов)"
            @click="copyAll"
          >
            <CopyIcon class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            class="p-1 rounded opacity-60 hover:opacity-100 transition-opacity disabled:opacity-30"
            style="color: var(--muted-foreground)"
            title="Скачать архив задачи (Markdown + изображения и файлы)"
            :disabled="isExporting"
            @click="downloadArchive"
          >
            <DownloadIcon class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Tabs as collapsible sections -->
    <div class="flex flex-col gap-1.5">
      <details
        v-for="(tab, name) in task.tabs"
        :key="name"
        class="rounded-lg border overflow-hidden group"
        style="
          background-color: var(--card);
          border-color: var(--border);
        "
      >
        <summary
          class="px-3 py-2.5 cursor-pointer text-sm font-medium flex items-center transition-colors duration-150"
          style="color: var(--foreground)"
        >
          {{ name }}
          <button
            v-if="name === 'Время' && hasTimeEntries"
            type="button"
            class="ml-auto p-1 rounded opacity-60 hover:opacity-100 transition-opacity"
            title="Скачать записи времени (CSV)"
            @click.stop="downloadCsv"
          >
            <DownloadIcon class="w-3.5 h-3.5" />
          </button>
        </summary>
        <div
          class="px-3 pb-3 text-xs whitespace-pre-wrap leading-relaxed border-t"
          style="
            border-color: var(--border);
            color: var(--muted-foreground);
          "
        >
          {{ tab.content }}
        </div>
      </details>
    </div>
  </div>
</template>