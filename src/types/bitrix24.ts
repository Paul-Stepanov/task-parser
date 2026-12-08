export interface Bitrix24TaskTab {
  content: string
  rawContent?: string
  elementId?: string
}

export interface TimeEntry {
  date: string
  time: string
  author: string
  text: string
}

export interface TaskFile {
  name: string
  /** null — ссылка извлекается при сборке архива активацией обработчика скачивания в чате. */
  url: string | null
}

export interface Bitrix24TaskData {
  taskId: string | null
  taskTitle: string
  title: string
  url: string
  timestamp: string
  tabs: Record<string, Bitrix24TaskTab>
  timeEntries?: TimeEntry[]
  images?: string[]
  files?: TaskFile[]
}

export interface Bitrix24ParserOptions {
  includeRawContent?: boolean
  maxContentLength?: number
}
