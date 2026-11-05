import type { AsproTimeData } from "@/types/aspro"
import { downloadBlob } from "@/utils/download"

export function downloadAsproCsv(data: AsproTimeData): void {
    const rows = [
        ["Примечание", "Время", "Задача", "Ссылка на задачу", "Дата создания записи", "Дата изменения записи"],
        ...data.entries.map((entry) => [
            entry.description,
            entry.time,
            entry.task,
            entry.taskUrl,
            entry.createdDate,
            entry.updatedDate,
        ]),
    ]
    if (data.totalRecords) rows.push(["Всего записей", data.totalRecords, "", "", "", ""])
    if (data.totalTime) rows.push(["Время (Всего)", data.totalTime, "", "", "", ""])
    const csv = rows.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(";")).join("\r\n")
    const timestamp = new Date().toLocaleString("sv-SE").replace(" ", "_").replaceAll(":", "-")
    downloadBlob(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), `aspro-time-entries-${timestamp}.csv`)
}
