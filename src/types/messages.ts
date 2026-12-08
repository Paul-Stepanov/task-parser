import type { Bitrix24TaskData } from "./bitrix24"
import type { GeneratedPrompt, PromptType } from "./prompts"

export interface ParseTaskRequest {
  action: "parseTask"
  includeManagerComments?: boolean
}

export interface ParseTaskResponse {
  success: boolean
  data?: Bitrix24TaskData
  error?: string
}

export interface ProbeChatFilesRequest {
  action: "probeChatFiles"
}

export interface ProbeChatFileEntry {
  name: string
  url: string
}

export interface ProbeChatFilesReport {
  itemsCount: number
  names: string[]
  captured: ProbeChatFileEntry[]
  probeError?: string
}

export interface ProbeChatFilesResponse {
  success: boolean
  report?: ProbeChatFilesReport
  error?: string
}

export interface GeneratePromptRequest {
  taskData: Bitrix24TaskData
  promptType: PromptType
}

export interface GeneratePromptResponse {
  success: boolean
  prompt?: GeneratedPrompt
  error?: string
}
