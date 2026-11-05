import type { AsproTimeData } from "@/types/aspro"

export default function parseAsproTimeEntries(): AsproTimeData {
    const tables = Array.from(document.querySelectorAll(".list3-table.airlist-host"))
    const table = tables.find((element) =>
        element.querySelector('[data-field="description"]') &&
        element.querySelector('[data-field="time_spent"]') &&
        element.querySelector('[data-field="linked_entity"]') &&
        element.querySelector('[data-field="created_date"]') &&
        element.querySelector('[data-field="updated_date"]'),
    )

    if (!table) throw new Error("Таблица учёта времени Aspro не найдена")

    const entries = Array.from(table.querySelectorAll(".airlist-row[data-id]")).map((row) => {
        const text = (selector: string): string => row.querySelector(selector)?.textContent?.trim() ?? ""
        const taskLink = row.querySelector<HTMLAnchorElement>('[data-field="linked_entity"] a[href]')

        return {
            description: text('[data-field="description"] .airlist-cell-text'),
            time: text('[data-field="time_spent"] a'),
            task: taskLink?.textContent?.trim() ?? "",
            taskUrl: taskLink?.href ?? "",
            createdDate: text('[data-field="created_date"]'),
            updatedDate: text('[data-field="updated_date"]'),
        }
    })
    const totals = Array.from(table.querySelectorAll(".airlist-footer .airlist-aggbar__chip"))
    const findTotal = (prefix: string): string | undefined => {
        const item = totals.find((element) =>
            element.querySelector(".airlist-aggbar__label")?.textContent?.trim().startsWith(prefix),
        )
        return item?.querySelector(".airlist-aggbar__value")?.textContent?.trim() || undefined
    }

    return {
        entries,
        totalRecords: findTotal("Всего записей"),
        totalTime: findTotal("Время"),
    }
}
