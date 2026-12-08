import type { Bitrix24TaskData, TaskFile, TimeEntry } from "@/types/bitrix24"

export default function parseBitrix24Task(
  includeManagerComments = false,
): Promise<{
  success: boolean
  data?: Bitrix24TaskData
  error?: string
  debugInfo?: Record<string, unknown>
}> {
  return new Promise((resolve) => {
    const hostname = window.location.hostname
    const url = window.location.href

    const isBitrix24 =
      hostname.includes("bitrix24.ru") ||
      hostname.includes("bitrix24.com") ||
      hostname.includes("onpeak.ru")

    const isTaskPage =
      url.includes("/tasks/task/view/") || url.includes("IFRAME=Y")

    if (!isBitrix24 || !isTaskPage) {
      resolve({
        success: false,
        error: "Not a Bitrix24 task page",
      })
      return
    }

    const MAX_WAIT_MS = 10000
    const POLL_INTERVAL_MS = 300

    type ParserResult = {
      data: Bitrix24TaskData | null
      error: string | null
      debugInfo?: Record<string, unknown>
    }

    function extractTextContent(element: Element | null): string {
      if (!element) return ""
      const cloned = element.cloneNode(true) as Element
      const unwantedSelectors = [
        "script",
        "style",
        "button",
        "input",
        "select",
        "textarea",
        ".ui-btn",
        ".btn",
        '[class*="button"]',
        ".toolbar",
        ".control-panel",
      ]
      for (const selector of unwantedSelectors) {
        for (const el of Array.from(cloned.querySelectorAll(selector))) {
          el.remove()
        }
      }
      return cloned.textContent?.trim().replace(/\s+/g, " ") || ""
    }

    function findEl(
      scope: Element | Document,
      selectors: string[],
    ): Element | null {
      for (const sel of selectors) {
        try {
          const el = scope.querySelector(sel)
          if (el) return el
        } catch {
          // invalid selector — skip
        }
      }
      return null
    }

    function extractTaskIdFromUrl(): string | null {
      const urlMatch = window.location.href.match(/\/tasks\/task\/view\/(\d+)/)
      if (urlMatch) return urlMatch[1]
      return null
    }

    function fieldEl(scope: Element, fieldId: string): Element | null {
      return scope.querySelector(`[data-task-field-id="${fieldId}"]`)
    }

    function fieldRawText(scope: Element, fieldId: string): string {
      const el = fieldEl(scope, fieldId)
      if (!el) return ""
      return extractTextContent(el)
    }

    function fieldUsersText(scope: Element, fieldId: string): string {
      const el = fieldEl(scope, fieldId)
      if (!el) return ""
      const names = Array.from(el.querySelectorAll(".b24-user-label-name"))
        .map((nameEl) => nameEl.textContent?.trim() || "")
        .filter((name) => name.length > 0)
      if (names.length > 0) return names.join(", ")
      return extractTextContent(el)
    }

    function deadlineText(scope: Element): string {
      const el = fieldEl(scope, "deadlineTs")
      if (!el) return ""
      const span =
        el.querySelector(
          ".tasks-field-deadline-text:not(.--display-none)",
        ) ?? el.querySelector(".tasks-field-deadline-text")
      return span?.textContent?.trim() || ""
    }

    function createdDateText(scope: Element): string {
      const el = fieldEl(scope, "createdTs")
      if (!el) return ""
      const span = el.querySelector(".tasks-field-created-date-text")
      return span?.textContent?.trim() || ""
    }

    function resolveImageUrl(img: Element): string | null {
      const src = img.getAttribute("src") || ""
      const raw = src.startsWith("data:")
        ? img.getAttribute("data-lazyload-src") ||
          img.getAttribute("data-src") ||
          ""
        : src
      if (raw.length === 0) return null
      try {
        return new URL(raw, window.location.href).href
      } catch {
        return null
      }
    }

    function appendImageMarkers(
      text: string,
      scope: Element,
      images: string[],
    ): string {
      const markers: string[] = []
      for (const img of Array.from(scope.querySelectorAll("img"))) {
        const url = resolveImageUrl(img)
        if (!url) continue
        images.push(url)
        markers.push(`[изображение ${images.length}]`)
      }
      if (markers.length === 0) return text
      return text.length > 0 ? `${text}\n\n${markers.join("\n")}` : markers.join("\n")
    }

    function resolveFileUrl(item: Element): string | null {
      const anchor = item.querySelector<HTMLAnchorElement>("a[href]")
      const anchorHref = anchor?.getAttribute("href") ?? ""
      const raw =
        anchorHref.length > 0 && anchorHref !== "#"
          ? anchorHref
          : item.querySelector("[data-src]")?.getAttribute("data-src") || ""
      if (raw.length === 0) return null
      try {
        return new URL(raw, window.location.href).href
      } catch {
        return null
      }
    }

    function collectFiles(scope: Element): { text: string; files: TaskFile[] } {
      const el = fieldEl(scope, "fileIds")
      if (!el) return { text: "", files: [] }
      const items = Array.from(el.querySelectorAll(".ui-tile-uploader-item"))
      const lines: string[] = []
      const files: TaskFile[] = []
      for (const item of items) {
        const titled = item.querySelector("[data-title]")
        const name =
          titled?.getAttribute("data-title") || item.textContent?.trim() || ""
        if (name.length === 0) continue
        lines.push(name)
        const url = resolveFileUrl(item)
        if (url) {
          files.push({ name, url })
        }
      }
      return { text: lines.join("\n"), files }
    }

    function chatFileName(item: Element): string {
      const titleEl = item.querySelector(".bx-im-base-file-item__title")
      return (
        titleEl?.getAttribute("title")?.trim() ||
        titleEl?.textContent?.trim() ||
        ""
      )
    }

    const REPORT_BLOCK_SELECTOR = ".tasks-field-reports"
    const REPORT_SECTION_LABEL = "Отчет по задаче"
    const MANAGER_NOTES_SECTION_LABEL = "Служебные заметки"

    function hiddenInputValue(container: Element, name: string): string {
      const input = container.querySelector<HTMLInputElement>(
        `input[type="hidden"][name="${name}"]`,
      )
      return input?.value.trim() ?? ""
    }

    function htmlReportToText(html: string): string {
      const doc = new DOMParser().parseFromString(html, "text/html")

      const items = Array.from(doc.body.querySelectorAll("li")).filter(
        (li) => li.closest("li") === null,
      )
      if (items.length > 0) {
        return items
          .map(
            (li) => `- ${li.textContent?.replace(/\s+/g, " ").trim() || ""}`,
          )
          .filter((line) => line.length > "- ".length)
          .join("\n")
      }

      for (const br of Array.from(doc.body.querySelectorAll("br"))) {
        br.replaceWith("\n")
      }
      return (doc.body.textContent ?? "").replace(/[ \t]+/g, " ").trim()
    }

    function reportsText(
      card: Element,
      withManagerComments: boolean,
    ): string {
      const container = card.querySelector(REPORT_BLOCK_SELECTOR)
      if (!container) return ""

      const sections: Array<[string, string]> = [
        [REPORT_SECTION_LABEL, hiddenInputValue(container, "UF_REPORT")],
      ]
      if (withManagerComments) {
        sections.push([
          MANAGER_NOTES_SECTION_LABEL,
          hiddenInputValue(container, "UF_MANAGER_COMMENT"),
        ])
      }

      return sections
        .map(([label, html]) => {
          const text = htmlReportToText(html)
          return text.length > 0 ? `${label}:\n${text}` : ""
        })
        .filter((text) => text.length > 0)
        .join("\n\n")
    }

    function descriptionText(card: Element, images: string[]): string {
      const field = card.querySelector(
        '.tasks-card-description-field[data-task-field-id="description"]',
      )
      if (!field) return ""
      const visible = field.querySelector(
        ":scope > .tasks-full-card-field-container",
      )
      if (!visible) return appendImageMarkers(extractTextContent(field), field, images)

      const clone = visible.cloneNode(true) as Element
      for (const el of Array.from(
        clone.querySelectorAll(
          ".tasks-card-entity-collapsible-footer, .print-ignore",
        ),
      )) {
        el.remove()
      }

      const paragraphs = Array.from(
        clone.querySelectorAll(".ui-typography-paragraph"),
      )
        .map((p) => p.textContent?.trim() || "")
        .filter((text) => text.length > 0)

      if (paragraphs.length > 0) {
        return appendImageMarkers(paragraphs.join("\n"), clone, images)
      }

      return appendImageMarkers(extractTextContent(clone), clone, images)
    }

    function metadataText(card: Element): string {
      const rows: Array<[string, string]> = [
        ["Постановщик", fieldUsersText(card, "creatorId")],
        ["Исполнитель", fieldUsersText(card, "responsibleIds")],
        ["Соисполнители", fieldUsersText(card, "accomplicesIds")],
        ["Крайний срок", deadlineText(card)],
        ["Статус", fieldRawText(card, "status")],
        ["Проект", fieldRawText(card, "groupId")],
        ["Стадия", fieldRawText(card, "stageId")],
        ["Теги", fieldRawText(card, "tags")],
        ["Дата создания", createdDateText(card)],
      ]
      return rows
        .filter(([, value]) => value.length > 0)
        .map(([label, value]) => `${label}: ${value}`)
        .join("\n")
    }

    function messageText(
      messageEl: Element,
      images: string[],
      files: TaskFile[],
    ): string {
      const parts: string[] = []

      const textEl = messageEl.querySelector(
        ".bx-im-message-text-content__container",
      )
      const text = textEl?.textContent?.trim().replace(/\s+/g, " ") || ""
      if (text) parts.push(text)

      const attachEl = messageEl.querySelector(
        ".bx-im-message-attach__container",
      )
      if (attachEl) {
        const attach = attachEl.textContent?.trim().replace(/\s+/g, " ") || ""
        parts.push(`[вложение: ${attach.substring(0, 100)}]`)
      }

      const fileItems = messageEl.querySelectorAll(
        ".bx-im-message-base-file__container .bx-im-base-file-item__container",
      )
      for (const item of Array.from(fileItems)) {
        const name = chatFileName(item)
        if (!name) continue
        files.push({ name, url: resolveFileUrl(item) })
        parts.push(`[файл ${files.length}: ${name.replace(/\]/g, ")")}]`)
      }

      const imageEls = messageEl.querySelectorAll(
        ".bx-im-message-image__container img, .bx-im-elements-media-gallery__item img",
      )
      for (const imageEl of Array.from(imageEls)) {
        const url = resolveImageUrl(imageEl)
        if (!url) continue
        images.push(url)
        parts.push(`[изображение ${images.length}]`)
      }

      return parts.join(" ")
    }

    function chatText(
      card: Element,
      images: string[],
      files: TaskFile[],
    ): string {
      const list = card.querySelector(".bx-im-message-list__container")
      if (!list) return ""

      const blocks: string[] = []
      const dateGroups = Array.from(
        list.querySelectorAll(".bx-im-message-list-date-group__container"),
      )

      for (const group of dateGroups) {
        const groupTitle =
          group
            .querySelector(".bx-im-message-list-date-group-title__text")
            ?.textContent?.trim() || ""
        const lines: string[] = []

        for (const messageEl of Array.from(
          group.querySelectorAll(".bx-im-message-base__container"),
        )) {
          const author =
            messageEl
              .querySelector(".bx-im-message-author-title__container")
              ?.textContent?.trim() || "Система"
          const time =
            messageEl
              .querySelector(".bx-im-message-status__date")
              ?.textContent?.trim() || ""
          const body = messageText(messageEl, images, files)
          if (!body) continue
          lines.push(`[${time}] ${author}: ${body}`)
        }

        if (lines.length > 0) {
          blocks.push(groupTitle ? `${groupTitle}\n${lines.join("\n")}` : lines.join("\n"))
        }
      }

      if (blocks.length > 0) return blocks.join("\n\n")

      const allMessages = Array.from(
        list.querySelectorAll(".bx-im-message-base__container"),
      )
      const lines = allMessages
        .map((messageEl) => messageText(messageEl, images, files))
        .filter((body) => body.length > 0)
      return lines.join("\n")
    }

    const TIME_SHEET_MAX_SCROLLS = 50
    const TIME_SHEET_SCROLL_WAIT_MS = 400

    function sleep(ms: number): Promise<void> {
      return new Promise((sleepResolve) => setTimeout(sleepResolve, ms))
    }

    function extractTimeEntry(item: Element): TimeEntry {
      return {
        date:
          item
            .querySelector(".tasks-time-tracking-list-column.--date span")
            ?.textContent?.trim() || "",
        time:
          item
            .querySelector(".tasks-time-tracking-list-column.--time span")
            ?.textContent?.trim() || "",
        author: item.querySelector(".b24-user-label-name")?.textContent?.trim() || "",
        text:
          item
            .querySelector(".tasks-time-tracking-list-item-view-text span")
            ?.textContent?.trim() || "",
      }
    }

    function formatTimeEntries(totalTime: string, entries: TimeEntry[]): string {
      const header = totalTime
        ? `Общее время: ${totalTime}\n\nЗаписи (${entries.length}):`
        : `Записи (${entries.length}):`
      const lines = entries.map((entry) => {
        const entryHeader = `[${entry.date}] ${entry.time} — ${entry.author}`
        if (!entry.text) return entryHeader
        const indentedText = entry.text
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .join("\n  ")
        return `${entryHeader}\n  ${indentedText}`
      })
      return `${header}\n${lines.join("\n")}`
    }

    function closeTimeSheet(openedByParser: boolean): void {
      if (!openedByParser) return
      document
        .querySelector(".tasks-task-time-tracking-sheet-close")
        ?.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true, view: window }),
        )
    }

    async function collectTimeEntries(
      card: Element,
    ): Promise<{ text: string; entries: TimeEntry[] } | null> {
      let sheet = document.querySelector(".tasks-task-time-tracking-sheet")
      const openedByParser = !sheet

      if (!sheet) {
        const trigger = card.querySelector(
          '[data-task-field-id="allowsTimeTracking"] .b24-hover-pill',
        )
        if (!trigger) return null

        trigger.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true, view: window }),
        )
        sheet = await waitForCondition(
          () => document.querySelector(".tasks-task-time-tracking-sheet"),
          MAX_WAIT_MS / 2,
        )
        if (!sheet) return null
      }

      const listContent = await waitForCondition(
        () => document.querySelector(".tasks-time-tracking-list-content"),
        MAX_WAIT_MS / 2,
      )
      if (!listContent) {
        closeTimeSheet(openedByParser)
        return null
      }

      let prevCount = -1
      let count = document.querySelectorAll(".tasks-time-tracking-list-item").length
      let scrolls = 0
      while (count > prevCount && scrolls < TIME_SHEET_MAX_SCROLLS) {
        prevCount = count
        const scroller = document.querySelector(
          ".tasks-task-time-tracking-sheet-content",
        )
        if (!scroller) break
        scroller.scrollTop = scroller.scrollHeight
        await sleep(TIME_SHEET_SCROLL_WAIT_MS)
        count = document.querySelectorAll(".tasks-time-tracking-list-item").length
        scrolls += 1
      }

      const entries = Array.from(
        document.querySelectorAll(".tasks-time-tracking-list-item"),
      ).map(extractTimeEntry)
      const totalTime =
        document
          .querySelector(".tasks-task-time-tracking-timer-current")
          ?.textContent?.trim() || ""

      closeTimeSheet(openedByParser)

      if (entries.length === 0) return null
      return { text: formatTimeEntries(totalTime, entries), entries }
    }

    function parseNewUiCard(
      card: Element,
      timeEntries: { text: string; entries: TimeEntry[] } | null,
      includeManagerComments: boolean,
    ): Bitrix24TaskData {
      const titleEl = card.querySelector('[data-task-field-id="title"]')
      const taskId =
        titleEl?.getAttribute("data-task-id") || extractTaskIdFromUrl()

      const taskTitle =
        titleEl?.getAttribute("data-task-field-value") ||
        titleEl?.querySelector("textarea")?.value ||
        titleEl?.textContent?.trim() ||
        (taskId ? `Задача #${taskId}` : "Задача")

      const tabs: Bitrix24TaskData["tabs"] = {}
      const images: string[] = []

      const metadata = metadataText(card)
      if (metadata.length > 0) {
        tabs["Метаданные"] = { content: metadata }
      }

      const description = descriptionText(card, images)
      if (description.length > 0) {
        tabs["Описание"] = { content: description }
      }

      const time = timeEntries?.text ?? fieldRawText(card, "allowsTimeTracking")
      if (time.length > 0) {
        tabs["Время"] = { content: time }
      }

      const { text: filesText, files: fileAssets } = collectFiles(card)
      if (filesText.length > 0) {
        tabs["Файлы"] = { content: filesText }
      }

      const reports = reportsText(card, includeManagerComments)
      if (reports.length > 0) {
        tabs["Отчет по задаче"] = { content: reports }
      }

      const chat = chatText(card, images, fileAssets)
      if (chat.length > 0) {
        tabs["Комментарии"] = { content: chat }
      }

      if (Object.keys(tabs).length === 0) {
        tabs["Полный контент"] = {
          content: extractTextContent(card).substring(0, 3000),
        }
      }

      return {
        taskId,
        taskTitle,
        title: document.title,
        url: window.location.href,
        timestamp: new Date().toISOString(),
        tabs,
        ...(timeEntries ? { timeEntries: timeEntries.entries } : {}),
        ...(images.length > 0 ? { images } : {}),
        ...(fileAssets.length > 0 ? { files: fileAssets } : {}),
      }
    }

    function parseLegacyIframe(iframeDoc: Document): ParserResult {
      const titleSelectors = [
        ".task-popup-pagetitle-item",
        "h1",
        ".task-title",
        '[class*="title"]',
      ]

      const taskId = extractTaskIdFromUrl()

      let taskTitle = ""
      for (const sel of titleSelectors) {
        const el = iframeDoc.querySelector(sel)
        if (el) {
          const text = extractTextContent(el)
          if (text.length > 5) {
            taskTitle = text
            break
          }
        }
      }
      if (!taskTitle) {
        const el = findEl(document, ["h1", "[data-bx-task-id]", ".task-title"])
        if (el) taskTitle = extractTextContent(el)
      }
      if (!taskTitle) taskTitle = taskId ? `Задача #${taskId}` : "Задача"

      const scopeSelectors = [
        "#tasks-iframe-popup-scope",
        ".task-detail-main",
        '[id*="task-detail"]',
        ".bx-task-detail-container",
        ".task-card-detail",
        ".main-ui-item-edit-container",
        ".task-detail",
        ".task-view",
      ]
      const taskScope = findEl(iframeDoc, scopeSelectors) || iframeDoc.body

      const tabs: Bitrix24TaskData["tabs"] = {}

      const descEl = findEl(taskScope, [
        "#task-detail-description",
        ".task-description",
        '[class*="description"]',
      ])
      if (descEl) {
        const content = extractTextContent(descEl)
        if (content.length > 10) {
          tabs["Описание"] = { content }
        }
      }

      const timeEl = findEl(taskScope, [
        "#task-time-block",
        '[id*="time"]',
        '[class*="timeman"]',
        '[class*="time"]',
      ])
      if (timeEl) {
        const content = extractTextContent(timeEl)
        if (content.length > 5) {
          tabs["Время"] = { content }
        }
      }

      const filesEl = findEl(taskScope, [
        "#task-files-block",
        '[class*="files"]',
        '[class*="disk"]',
      ])
      if (filesEl) {
        const fileItems = filesEl.querySelectorAll(
          'a[href*="download"], [class*="file-item"]',
        )
        const files = Array.from(fileItems)
          .map(
            (el) => el.textContent?.trim() || el.getAttribute("title") || "",
          )
          .filter((text) => text.length > 0)
        if (files.length > 0) {
          tabs["Файлы"] = { content: files.join("\n") }
        }
      }

      const commentsEl = findEl(taskScope, [
        "#task-comments-block",
        ".task-comments-container",
        '[id*="comments"]',
        '[class*="comment"]',
      ])
      if (commentsEl) {
        const content = extractTextContent(commentsEl)
        if (content.length > 10) {
          tabs["Комментарии"] = { content }
        }
      }

      if (Object.keys(tabs).length === 0) {
        tabs["Полный контент"] = {
          content: extractTextContent(taskScope).substring(0, 3000),
        }
      }

      return {
        data: {
          taskId,
          taskTitle,
          title: document.title,
          url: window.location.href,
          timestamp: new Date().toISOString(),
          tabs,
        },
        error: null,
      }
    }

    function collectDebugInfo(): Record<string, unknown> {
      return {
        url: window.location.href,
        title: document.title,
        taskCardFound: !!document.querySelector(".tasks-full-card"),
        iframeCount: document.querySelectorAll("iframe").length,
        iframes: Array.from(document.querySelectorAll("iframe")).map(
          (iframe) => ({
            src: iframe.src,
            id: iframe.id,
            className: iframe.className,
          }),
        ),
      }
    }

    function waitForCondition<T>(
      check: () => T | null,
      timeoutMs: number,
    ): Promise<T | null> {
      const startTime = Date.now()
      return new Promise((checkResolve) => {
        function poll() {
          const value = check()
          if (value) {
            checkResolve(value)
            return
          }
          if (Date.now() - startTime > timeoutMs) {
            checkResolve(null)
            return
          }
          setTimeout(poll, POLL_INTERVAL_MS)
        }
        poll()
      })
    }

    async function run(): Promise<void> {
      const card = await waitForCondition(
        () => document.querySelector(".tasks-full-card"),
        MAX_WAIT_MS / 2,
      )
      if (card) {
        const timeEntries = await collectTimeEntries(card)
        resolve({
          success: true,
          data: parseNewUiCard(card, timeEntries, includeManagerComments),
        })
        return
      }

      const taskIframe = document.querySelector(
        'iframe[src*="IFRAME=Y&IFRAME_TYPE=SIDE_SLIDER"]',
      ) as HTMLIFrameElement | null

      if (!taskIframe) {
        resolve({
          success: false,
          error:
            "Не найдена карточка задачи. Убедитесь, что задача открыта и страница полностью загружена.",
          debugInfo: collectDebugInfo(),
        })
        return
      }

      const iframeDoc = await waitForCondition<Document | null>(() => {
        try {
          const doc =
            taskIframe.contentDocument ||
            (taskIframe.contentWindow?.document as Document | null | undefined)
          if (doc && doc.readyState === "complete") return doc
        } catch {
          // Cross-origin error — продолжаем ждать
        }
        return null
      }, MAX_WAIT_MS / 2)

      if (!iframeDoc) {
        resolve({
          success: false,
          error: "Не удалось получить доступ к iframe после ожидания",
          debugInfo: collectDebugInfo(),
        })
        return
      }

      const legacyResult = parseLegacyIframe(iframeDoc)
      if (legacyResult.data) {
        resolve({ success: true, data: legacyResult.data })
      } else {
        resolve({
          success: false,
          error: legacyResult.error || "Не удалось извлечь данные задачи",
          debugInfo: collectDebugInfo(),
        })
      }
    }

    run().catch((error) => {
      resolve({
        success: false,
        error: `Ошибка при парсинге: ${error instanceof Error ? error.message : "Unknown error"}`,
      })
    })
  })
}