import { strToU8, zipSync } from "fflate"
import type { Bitrix24TaskData, TaskFile } from "@/types/bitrix24"
import type {
  ProbeChatFilesReport,
  ProbeChatFilesResponse,
} from "@/types/messages"
import { downloadBlob } from "@/utils/download"
import { orderedTabNames } from "@/utils/prompts"

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
}

const FILE_EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "application/zip": "zip",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "text/csv": "csv",
}

const FILES_TAB_NAME = "Файлы"
const IMAGE_MARKER_PATTERN = /\[изображение (\d+)\]/g
const CHAT_FILE_MARKER_PATTERN = /\[файл (\d+): ([^\]]+)\]/g
const FILE_NAME_MAX_LENGTH = 100

interface MarkdownLinks {
  /** Номер изображения (с 1) → относительный путь файла в архиве. */
  imageFileNames: Map<number, string>
  fileLinks: Array<{ name: string; entryName: string }>
  /** Глобальный номер файла (с 1) → относительный путь в архиве, для маркеров [файл N: …]. */
  chatFileEntries: Map<number, string>
  failures: string[]
}

interface FetchedAsset {
  bytes: Uint8Array
  contentType: string
}

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\p{C}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FILE_NAME_MAX_LENGTH)
}

function extensionFromContentType(contentType: string): string | null {
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? ""
  return IMAGE_EXTENSIONS[type] ?? FILE_EXTENSIONS[type] ?? null
}

function withExtension(name: string, ext: string | null): string {
  if (ext === null || /\.[a-z0-9]{1,8}$/i.test(name)) return name
  return `${name}.${ext}`
}

async function fetchAsset(url: string): Promise<FetchedAsset> {
  const response = await fetch(url, { credentials: "include" })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.toLowerCase().includes("text/html")) {
    throw new Error("Получена HTML-страница вместо файла")
  }
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType }
}

/** Ссылки на файлы чата извлекаются активацией штатного обработчика скачивания в чате задачи.
 * Возвращает диагностическое сообщение, если часть ссылок осталась неразрешённой. */
async function resolveUnresolvedFileUrls(
  task: Bitrix24TaskData,
): Promise<string | null> {
  const unresolved = (task.files ?? []).filter((file) => file.url === null)
  if (unresolved.length === 0) return null

  let report: ProbeChatFilesReport | null = null
  try {
    const response: ProbeChatFilesResponse = await chrome.runtime.sendMessage({
      action: "probeChatFiles",
    })
    if (!response) {
      return "ссылки на файлы чата: проба не выполнена, фон не ответил"
    }
    if (!response.success || !response.report) {
      return `ссылки на файлы чата: проба завершилась ошибкой (${response.error ?? "нет отчёта"})`
    }
    report = response.report
  } catch (error) {
    return `ссылки на файлы чата: проба не выполнена (${error instanceof Error ? error.message : String(error)})`
  }

  const urlsByName = new Map<string, string[]>()
  for (const entry of report.captured) {
    const urls = urlsByName.get(entry.name) ?? []
    urls.push(entry.url)
    urlsByName.set(entry.name, urls)
  }
  for (const file of unresolved) {
    const url = urlsByName.get(file.name)?.shift()
    if (url) file.url = url
  }

  const remaining = unresolved.filter((file) => file.url === null).length
  if (remaining === 0) return null
  const probeErrorSuffix = report.probeError ? `; ошибка пробы: ${report.probeError}` : ""
  return `ссылки на файлы чата: перехвачено ${report.captured.length} из ${report.names.length} (элементов в DOM ${report.itemsCount})${probeErrorSuffix}; имена в чате: ${report.names.join("; ") || "—"}`
}

function replaceImageMarkers(content: string, links?: MarkdownLinks): string {
  if (!links || links.imageFileNames.size === 0) return content
  return content.replace(IMAGE_MARKER_PATTERN, (match, num: string) => {
    const entryName = links.imageFileNames.get(Number(num))
    return entryName ? `![изображение ${num}](${entryName})` : match
  })
}

function replaceChatFileMarkers(content: string, links?: MarkdownLinks): string {
  if (!links || links.chatFileEntries.size === 0) return content
  return content.replace(
    CHAT_FILE_MARKER_PATTERN,
    (match, num: string, name: string) => {
      const entryName = links.chatFileEntries.get(Number(num))
      return entryName ? `[${name}](${entryName})` : match
    },
  )
}

/**
 * Полный парсинг задачи в Markdown без промптов. Без links изображения и
 * вложения остаются текстовыми маркерами и списком имён — используется для
 * «Копировать всё».
 */
export function buildTaskMarkdown(
  task: Bitrix24TaskData,
  links?: MarkdownLinks,
): string {
  const lines: string[] = []

  lines.push(`# ${task.taskTitle || task.title || "Задача"}`, "")
  lines.push(`- **ID:** ${task.taskId ?? "N/A"}`)
  lines.push(`- **URL:** ${task.url}`)
  lines.push(
    `- **Дата парсинга:** ${new Date(task.timestamp).toLocaleString("ru-RU")}`,
    "",
  )

  for (const tabName of orderedTabNames(Object.keys(task.tabs))) {
    const content = task.tabs[tabName]?.content ?? ""
    if (content.length === 0) continue

    lines.push(`## ${tabName}`, "")
    if (tabName === FILES_TAB_NAME && (links?.fileLinks.length ?? 0) > 0) {
      for (const file of links?.fileLinks ?? []) {
        lines.push(`- [${file.name}](${file.entryName})`)
      }
    } else {
      lines.push(replaceChatFileMarkers(replaceImageMarkers(content, links), links))
    }
    lines.push("")
  }

  if ((links?.failures.length ?? 0) > 0) {
    lines.push("## Не удалось скачать", "")
    for (const failure of links?.failures ?? []) {
      lines.push(`- ${failure}`)
    }
    lines.push("")
  }

  return `${lines.join("\n").trimEnd()}\n`
}

/** Собирает и скачивает ZIP-архив задачи, возвращает число записей в «Не удалось скачать». */
export async function downloadTaskArchive(
  task: Bitrix24TaskData,
): Promise<number> {
  const probeDiagnostic = await resolveUnresolvedFileUrls(task)

  const taskId = task.taskId ?? "unknown"
  const root = `task-${taskId}`

  const entries: Record<string, Uint8Array> = {}
  const links: MarkdownLinks = {
    imageFileNames: new Map(),
    fileLinks: [],
    chatFileEntries: new Map(),
    failures: [],
  }

  const imageUrls = task.images ?? []
  for (let index = 0; index < imageUrls.length; index += 1) {
    const url = imageUrls[index]
    try {
      const { bytes, contentType } = await fetchAsset(url)
      const ext = extensionFromContentType(contentType) ?? "png"
      const entryName = `files/img-${pad2(index + 1)}.${ext}`
      entries[`${root}/${entryName}`] = bytes
      links.imageFileNames.set(index + 1, entryName)
    } catch {
      links.failures.push(`изображение ${index + 1}: ${url}`)
    }
  }

  const files: TaskFile[] = task.files ?? []
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    if (file.url === null) {
      links.failures.push(`файл ${file.name}: не удалось получить ссылку`)
      continue
    }
    try {
      const { bytes, contentType } = await fetchAsset(file.url)
      const ext = extensionFromContentType(contentType)
      const entryName = `files/file-${pad2(index + 1)}-${withExtension(sanitizeFileName(file.name), ext)}`
      entries[`${root}/${entryName}`] = bytes
      links.fileLinks.push({ name: file.name, entryName })
      links.chatFileEntries.set(index + 1, entryName)
    } catch {
      links.failures.push(`файл ${file.name}: ${file.url}`)
    }
  }

  const probeDiagnosticText = probeDiagnostic
    ? `${probeDiagnostic} — детали в консоли страницы [TaskParser]`
    : null
  if (probeDiagnosticText) {
    links.failures.push(probeDiagnosticText)
  }

  const zipped = zipSync({
    [`${root}/task-${taskId}.md`]: strToU8(buildTaskMarkdown(task, links)),
    ...entries,
  })
  downloadBlob(
    new Blob([zipped], { type: "application/zip" }),
    `task-${taskId}.zip`,
  )
  return links.failures.length
}
