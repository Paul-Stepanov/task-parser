import type { Bitrix24TaskData, TimeEntry } from "@/types/bitrix24"

const CSV_COLUMN_SEPARATOR = ";"
const CSV_HEADERS = ["Дата", "Время", "Часы", "Автор", "Комментарий"]

function escapeCsvValue(value: string): string {
  const escaped = value.replace(/"/g, '""')
  if (
    escaped.includes(CSV_COLUMN_SEPARATOR) ||
    escaped.includes('"') ||
    escaped.includes("\n")
  ) {
    return `"${escaped}"`
  }
  return escaped
}

export function toDecimalHours(time: string): string {
  const match = time.match(/^(\d+):(\d{2}):(\d{2})$/)
  if (!match) return ""
  const hours =
    Number(match[1]) + Number(match[2]) / 60 + Number(match[3]) / 3600
  return hours.toFixed(2).replace(".", ",")
}

export function toCsv(entries: TimeEntry[]): string {
  const rows = [CSV_HEADERS]
  for (const entry of entries) {
    rows.push([
      entry.date,
      entry.time,
      toDecimalHours(entry.time),
      entry.author,
      entry.text,
    ])
  }
  return rows.map((row) => row.map(escapeCsvValue).join(CSV_COLUMN_SEPARATOR)).join("\r\n")
}

export function downloadTimeEntriesCsv(task: Bitrix24TaskData): void {
  const entries = task.timeEntries
  if (!entries || entries.length === 0) return

  const blob = new Blob(["\uFEFF" + toCsv(entries)], {
    type: "text/csv;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `task-${task.taskId ?? "unknown"}-time-entries.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}