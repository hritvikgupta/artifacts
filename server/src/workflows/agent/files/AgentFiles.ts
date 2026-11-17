/**
 * The files an Agent reads (Sim's Files field): stored files of this space, given as file objects, their ids, or an
 * earlier block's files (a tag such as <start.files> arrives as their JSON). A text file is given as its text and a PDF
 * as its text, page by page, in the task's message; a picture through view_file (tools/ViewFileTool.ts), whose answer
 * shows it to the model.
 */
import fs from 'node:fs'
import { storedFile, uploadPath } from '../../../assets/images.ts'
import { readPdfBytes } from '../../../pdfs/text.ts'
import type { ToolImage } from '../tools/ToolAnswer.ts'

/** A picture among the files: its name, and its bytes for the model. */
export type Picture = ToolImage & { name: string }

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export class AgentFiles {
  /** Reads the files the block's Files field gives. A file that is not in this space fails the block. */
  static async read(v: unknown, spaceId: string): Promise<AgentFiles> {
    const files = new AgentFiles()
    for (const f of AgentFiles.listOf(v)) {
      const id = typeof f === 'string' ? f : isRecord(f) ? String(f.id ?? (typeof f.url === 'string' ? f.url.split('/').pop() : '') ?? '') : ''
      if (!id) continue
      const file = storedFile(id)
      if (!file || file.space_id !== spaceId) throw new Error(`There is no file "${id}" in this space.`)
      const bytes = fs.readFileSync(uploadPath(file.id))
      files.raw.push({ name: file.name, bytes })
      if (file.mime.startsWith('image/')) {
        files.pictures.push({ name: file.name, data: bytes.toString('base64'), mimeType: file.mime })
        files.lines.push(`## ${file.name} (${file.mime})\nA picture: look at it with view_file (name "${file.name}").`)
      } else if (file.mime === 'application/pdf') {
        const pdf = await readPdfBytes(new Uint8Array(bytes))
        files.lines.push(`## ${file.name} (PDF, ${pdf.pages} pages)\n${pdf.text.map((p) => `[page ${p.page}]\n${p.text}`).join('\n\n')}${pdf.not_read ? `\n[${pdf.not_read}]` : ''}${pdf.note ? `\n[${pdf.note}]` : ''}`)
      } else files.lines.push(`## ${file.name} (${file.mime})\n${bytes.toString('utf8')}`)
    }
    return files
  }

  /** Each file as its task message gives it. */
  readonly lines: string[] = []
  /** The pictures, for view_file. */
  readonly pictures: Picture[] = []
  /** Every file's bytes, by its name: what is put in the run's computer (files/). */
  readonly raw: Array<{ name: string; bytes: Uint8Array }> = []

  private constructor() {}

  /** The files the field gives: a list, a JSON list or object, ids split by spaces or commas, or one file object. */
  private static listOf(v: unknown): unknown[] {
    if (Array.isArray(v)) return v
    if (typeof v === 'string' && v.trim()) {
      const t = v.trim()
      try {
        const parsed = JSON.parse(t)
        return Array.isArray(parsed) ? parsed : [parsed]
      } catch {
        return t.split(/[\s,]+/)
      }
    }
    if (isRecord(v)) return [v]
    return []
  }
}
