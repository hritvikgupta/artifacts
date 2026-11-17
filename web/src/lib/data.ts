/** The person's Data (their files, for workflows in any space): adding files, and sizes as people read them. */
import { api, type DataFile } from '@/lib/api'

/** A size as people read it. */
export const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

/** Adds files to the person's Data, one after another; what was added. */
export async function addToData(files: File[], progress?: (done: number) => void): Promise<DataFile[]> {
  const added: DataFile[] = []
  for (const file of files) {
    const form = new FormData()
    form.append('file', file)
    added.push(await api.post<DataFile>('/data', form))
    progress?.(added.length)
  }
  return added
}
