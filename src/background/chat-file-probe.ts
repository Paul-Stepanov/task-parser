export interface ProbeChatFileResult {
  name: string
  url: string
}

export interface ProbeChatFileReport {
  itemsCount: number
  names: string[]
  captured: ProbeChatFileResult[]
  probeError?: string
}

/** Функция сериализуется в MAIN world как есть: все хелперы должны быть внутри её тела. */
export default async function probeChatFileDownloadUrls(): Promise<ProbeChatFileReport> {
  const LOG_PREFIX = "[TaskParser]"
  const ITEM_CLICK_WAIT_MS = 700
  const DIALOG_CLOSE_WAIT_MS = 200
  const ITEM_SETTLE_WAIT_MS = 100
  const PROBE_SETTLE_WAIT_MS = 300

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  function chatFileName(item: Element): string {
    const titleEl = item.querySelector(".bx-im-base-file-item__title")
    return (
      titleEl?.getAttribute("title")?.trim() ||
      titleEl?.textContent?.trim() ||
      ""
    )
  }

  function closeTopDialog(): void {
    for (const type of ["keydown", "keyup"]) {
      document.dispatchEvent(
        new KeyboardEvent(type, {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          which: 27,
          bubbles: true,
          cancelable: true,
        }),
      )
    }
  }

  function dedupe(entries: ProbeChatFileResult[]): ProbeChatFileResult[] {
    const seen = new Set<string>()
    return entries.filter((entry) => {
      const key = `${entry.name}|${entry.url}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  try {
    const scope = document.querySelector(".tasks-full-card") ?? document
    const items = Array.from(
      scope.querySelectorAll(
        ".bx-im-message-base-file__container .bx-im-base-file-item__container",
      ),
    )
    const entries = items
      .map((item) => ({ item, name: chatFileName(item) }))
      .filter((entry) => entry.name.length > 0)

    console.info(
      `${LOG_PREFIX} проба файлов чата: элементов в DOM ${items.length}, с именем ${entries.length}`,
    )

    const captured: ProbeChatFileResult[] = []
    if (entries.length === 0) {
      return { itemsCount: items.length, names: [], captured }
    }

    let currentName = ""
    let currentItemCaptured = false

    const originalOpen = window.open
    const originalAnchorClick = HTMLAnchorElement.prototype.click
    const originalAnchorDispatch = HTMLAnchorElement.prototype.dispatchEvent

    function resolveUrl(raw: string): string | null {
      if (raw.length === 0 || raw === "#") return null
      try {
        return new URL(raw, window.location.href).href
      } catch {
        return null
      }
    }

    function isDownloadUrl(url: string): boolean {
      return url.includes("download") || url.includes("attachedId=")
    }

    function captureAndSwallow(raw: string): boolean {
      const url = resolveUrl(raw)
      if (url === null || !isDownloadUrl(url)) return false
      captured.push({ name: currentName, url })
      currentItemCaptured = true
      console.info(`${LOG_PREFIX} перехвачен URL: ${currentName} → ${url}`)
      return true
    }

    window.open = ((url?: string | URL, target?: string, features?: string) => {
      const raw = typeof url === "string" ? url : (url?.toString() ?? "")
      if (captureAndSwallow(raw)) return null
      return originalOpen.call(window, url, target, features)
    }) as typeof window.open

    HTMLAnchorElement.prototype.click = function (
      this: HTMLAnchorElement,
    ): void {
      if (captureAndSwallow(this.getAttribute("href") ?? "")) return
      originalAnchorClick.call(this)
    }

    HTMLAnchorElement.prototype.dispatchEvent = function (
      this: HTMLAnchorElement,
      event: Event,
    ): boolean {
      if (
        event.type === "click" &&
        captureAndSwallow(this.getAttribute("href") ?? "")
      ) {
        return false
      }
      return originalAnchorDispatch.call(this, event)
    }

    function clickItem(target: Element): void {
      target.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          view: window,
        }),
      )
    }

    try {
      for (const entry of entries) {
        currentName = entry.name
        currentItemCaptured = false

        const icon = entry.item.querySelector<HTMLElement>(
          ".bx-im-base-file-item__download-icon",
        )
        if (icon) {
          clickItem(icon)
        } else {
          console.info(
            `${LOG_PREFIX} иконка скачивания не найдена: ${currentName}`,
          )
        }

        if (!currentItemCaptured) {
          console.info(
            `${LOG_PREFIX} перехвата нет, клик по элементу файла: ${currentName}`,
          )
          const itemTarget =
            entry.item.querySelector<HTMLElement>(
              ".bx-im-base-file-item__viewer-container",
            ) ?? entry.item
          clickItem(itemTarget)
          await sleep(ITEM_CLICK_WAIT_MS)
          closeTopDialog()
          await sleep(DIALOG_CLOSE_WAIT_MS)
        }
        await sleep(ITEM_SETTLE_WAIT_MS)
      }
      await sleep(PROBE_SETTLE_WAIT_MS)
    } finally {
      window.open = originalOpen
      HTMLAnchorElement.prototype.click = originalAnchorClick
      HTMLAnchorElement.prototype.dispatchEvent = originalAnchorDispatch
    }

    const names = entries.map((entry) => entry.name)
    console.info(
      `${LOG_PREFIX} проба завершена: перехвачено ${captured.length} из ${entries.length}`,
    )
    return { itemsCount: items.length, names, captured: dedupe(captured) }
  } catch (error) {
    console.info(`${LOG_PREFIX} ошибка пробы: ${String(error)}`)
    return {
      itemsCount: -1,
      names: [],
      captured: [],
      probeError: String(error),
    }
  }
}
