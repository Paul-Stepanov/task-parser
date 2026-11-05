<script setup lang="ts">
import { ref } from "vue"
import type { ParseAsproRequest, ParseAsproResponse } from "@/types/aspro"
import { useToast } from "@/composables/useToast"
import DownloadIcon from "@/ui/common/components/icons/DownloadIcon.vue"
import { downloadAsproCsv } from "@/utils/aspro-csv"

const isParsing = ref(false)
const { success, error: showError } = useToast()

async function handleExport(): Promise<void> {
    isParsing.value = true

    try {
        const request: ParseAsproRequest = { action: "parseAspro" }
        const response: ParseAsproResponse = await chrome.runtime.sendMessage(request)
        if (!response.success || !response.data) {
            throw new Error(response.error || "Не удалось получить записи Aspro")
        }
        if (response.data.entries.length === 0) {
            showError("На текущей странице записи не найдены")
            return
        }
        downloadAsproCsv(response.data)
        success(`Выгружено записей: ${response.data.entries.length}`)
    } catch (error) {
        showError(error instanceof Error ? error.message : "Ошибка выгрузки Aspro")
    } finally {
        isParsing.value = false
    }
}
</script>

<template>
    <button
        type="button"
        class="inline-flex self-start cursor-pointer items-center gap-1.5 rounded-md border border-[var(--accent)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--muted)] disabled:opacity-50"
        :disabled="isParsing"
        title="Скачать записи Aspro Cloud в CSV"
        @click="handleExport"
    >
        <DownloadIcon class="w-3 h-3" />
        {{ isParsing ? "Выгрузка..." : "Aspro · CSV" }}
    </button>
</template>
