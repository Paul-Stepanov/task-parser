import { strToU8, zipSync } from "fflate"
import type { Bitrix24TaskData } from "@/types/bitrix24"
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
const FILE_NAME_MAX_LENGTH = 100

interface MarkdownLinks {
  /** Номер изображения (с 1) → имя файла в архиве. */
  imageFileNames: Map<number, string>
  fileLinks: Array<{ name: string; entryName: string }>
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

function replaceImageMarkers(content: string, links?: MarkdownLinks): string {
  if (!links || links.imageFileNames.size === 0) return content
  return content.replace(IMAGE_MARKER_PATTERN, (match, num: string) => {
    const entryName = links.imageFileNames.get(Number(num))
    return entryName ? `![изображение ${num}](${entryName})` : match
  })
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
      lines.push(replaceImageMarkers(content, links))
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

export async function downloadTaskArchive(
  task: Bitrix24TaskData,
): Promise<void> {
  const entries: Record<string, Uint8Array> = {}
  const links: MarkdownLinks = {
    imageFileNames: new Map(),
    fileLinks: [],
    failures: [],
  }

  const imageUrls = task.images ?? []
  for (let index = 0; index < imageUrls.length; index += 1) {
    const url = imageUrls[index]
    try {
      const { bytes, contentType } = await fetchAsset(url)
      const ext = extensionFromContentType(contentType) ?? "png"
      const entryName = `img-${pad2(index + 1)}.${ext}`
      entries[entryName] = bytes
      links.imageFileNames.set(index + 1, entryName)
    } catch {
      links.failures.push(`изображение ${index + 1}: ${url}`)
    }
  }

  const files = task.files ?? []
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    try {
      const { bytes, contentType } = await fetchAsset(file.url)
      const ext = extensionFromContentType(contentType)
      const entryName = `file-${pad2(index + 1)}-${withExtension(sanitizeFileName(file.name), ext)}`
      entries[entryName] = bytes
      links.fileLinks.push({ name: file.name, entryName })
    } catch {
      links.failures.push(`файл ${file.name}: ${file.url}`)
    }
  }

  const taskId = task.taskId ?? "unknown"
  const zipped = zipSync({
    [`task-${taskId}.md`]: strToU8(buildTaskMarkdown(task, links)),
    ...entries,
  })
  downloadBlob(
    new Blob([zipped], { type: "application/zip" }),
    `task-${taskId}.zip`,
  )
}
