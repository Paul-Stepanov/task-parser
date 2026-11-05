export interface AsproTimeEntry {
    description: string
    time: string
    task: string
    taskUrl: string
    createdDate: string
    updatedDate: string
}

export interface ParseAsproRequest {
    action: "parseAspro"
}

export interface AsproTimeData {
    entries: AsproTimeEntry[]
    totalRecords?: string
    totalTime?: string
}

export interface ParseAsproResponse {
    success: boolean
    data?: AsproTimeData
    error?: string
}
