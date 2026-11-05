import parseBitrix24Task from "./parser-function"
import parseAsproTimeEntries from "./aspro-parser"
import type { ParseTaskRequest } from "@/types/messages"
import type { ParseAsproRequest } from "@/types/aspro"

// Open side panel when user clicks the extension icon
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id !== undefined) {
    await chrome.sidePanel.open({ tabId: tab.id })
  }
})

chrome.runtime.onMessage.addListener(
  (message: ParseTaskRequest | ParseAsproRequest, _sender, sendResponse) => {
    if (message.action === "parseAspro") {
      handleParseAspro()
        .then((data) => sendResponse({ success: true, data }))
        .catch((error) => {
          sendResponse({
            success: false,
            error: error instanceof Error ? error.message : "Ошибка парсинга Aspro",
          })
        })
      return true
    }
    if (message.action === "parseTask") {
      handleParseTask(message.includeManagerComments === true)
        .then((result) => sendResponse(result))
        .catch((error) => {
          sendResponse({
            success: false,
            error: error instanceof Error ? error.message : "Unknown error",
          })
        })
      return true // async response
    }
  },
)

async function handleParseAspro() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.id) throw new Error("Нет активной вкладки")

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: parseAsproTimeEntries,
  })
  const result = results[0]?.result
  if (!result) throw new Error("Не удалось получить данные со страницы")
  return result
}

async function handleParseTask(includeManagerComments: boolean) {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  })

  if (!tab?.id) {
    return { success: false, error: "Нет активной вкладки" }
  }

  if (
    !tab.url ||
    tab.url.startsWith("chrome://") ||
    tab.url.startsWith("chrome-extension://")
  ) {
    return { success: false, error: "Невозможно парсить системные страницы" }
  }

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: parseBitrix24Task,
    args: [includeManagerComments],
  })

  const result = results[0]?.result

  if (!result) {
    return { success: false, error: "Не удалось получить данные со страницы" }
  }

  return result
}

self.onerror = function (message, source, lineno, colno, error) {
  console.info("Error: " + message)
  console.info("Source: " + source)
  console.info("Line: " + lineno)
  console.info("Column: " + colno)
  console.info("Error object: " + error)
}

console.info("Task Parser background script loaded")

export {}
