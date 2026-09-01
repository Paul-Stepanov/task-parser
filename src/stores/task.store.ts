import { defineStore } from "pinia"
import { ref, computed } from "vue"
import type { Bitrix24TaskData } from "@/types/bitrix24"
import type {
  ParseTaskRequest,
  ParseTaskResponse,
} from "@/types/messages"
import { useBrowserSyncStorage } from "@/composables/useBrowserStorage"
import { useToast } from "@/composables/useToast"

export const useTaskStore = defineStore("task", () => {
  const { success, error } = useToast()

  const currentTask = ref<Bitrix24TaskData | null>(null)
  const isParsing = ref(false)
  const parseError = ref<string | null>(null)
  const { data: includeManagerComments } = useBrowserSyncStorage<boolean>(
    "parse-include-manager-comments",
    false,
  )

  const hasTask = computed(() => currentTask.value !== null)
  const taskId = computed(() => currentTask.value?.taskId ?? null)

  async function parseTaskFromCurrentTab() {
    isParsing.value = true
    parseError.value = null

    try {
      const request: ParseTaskRequest = {
        action: "parseTask",
        includeManagerComments: includeManagerComments.value,
      }
      const response: ParseTaskResponse = await chrome.runtime.sendMessage(
        request,
      )

      if (response?.success && response.data) {
        currentTask.value = response.data
        success("Задача успешно спарсена")
      } else {
        parseError.value = response?.error || "Ошибка парсинга задачи"
        error(parseError.value)
      }
    } catch (err) {
      parseError.value =
        err instanceof Error ? err.message : "Неизвестная ошибка"
      error(parseError.value)
    } finally {
      isParsing.value = false
    }
  }

  function clearTask() {
    currentTask.value = null
    parseError.value = null
  }

  return {
    currentTask,
    isParsing,
    parseError,
    includeManagerComments,
    hasTask,
    taskId,
    parseTaskFromCurrentTab,
    clearTask,
  }
})
