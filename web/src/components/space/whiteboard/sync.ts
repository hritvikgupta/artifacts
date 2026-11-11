/**
 * Keeps an Excalidraw canvas and a whiteboard's live document (board.<id>) the same, both ways, the
 * way Excalidraw's own collaboration does: element by element, the newer version wins.
 *
 *   elements  Y.Map id → the whole Excalidraw element (deleting one deletes its key)
 *   files     Y.Map file id → { mimeType, url }: the picture, stored as a space upload
 *
 * People's changes go in as they draw (a few times a second while dragging); everyone else's come in
 * through reconcileElements, so what someone is typing or dragging right now is never overwritten.
 * Changes that come in are never part of the person's own undo history. Cursors, names and selections
 * travel on the channel's awareness, the agent's too (the server shows it there while it writes).
 */
import { CaptureUpdateAction, reconcileElements, restoreElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement, OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFileData, BinaryFiles, Collaborator, ExcalidrawImperativeAPI, SocketId } from '@excalidraw/excalidraw/types'
import type { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'
import { api } from '@/lib/api'

type StoredFile = { mimeType: string; url: string }
export type Me = { id: string; name: string; color: string }

const ORIGIN = Symbol('this page')
const FLUSH_MS = 50

type Remote = Parameters<typeof reconcileElements>[1][number]

export class BoardSync {
  private readonly elements: Y.Map<ExcalidrawElement>
  private readonly files: Y.Map<StoredFile>
  private pending: ReturnType<typeof setTimeout> | null = null
  private latest: readonly ExcalidrawElement[] = []
  private uploading = new Set<string>()
  private lastSelection = ''
  private lastPointer = 0
  private unsubscribe: Array<() => void> = []
  private readonly doc: Y.Doc
  private readonly awareness: Awareness | null
  private readonly excalidraw: ExcalidrawImperativeAPI
  private readonly opts: { me: Me; canEdit: boolean; spaceId: string }

  constructor(doc: Y.Doc, awareness: Awareness | null, excalidraw: ExcalidrawImperativeAPI, opts: { me: Me; canEdit: boolean; spaceId: string }) {
    this.doc = doc
    this.awareness = awareness
    this.excalidraw = excalidraw
    this.opts = opts
    this.elements = doc.getMap('elements')
    this.files = doc.getMap('files')
    this.load()
    const onElements = (event: Y.YMapEvent<ExcalidrawElement>) => {
      if (event.transaction.origin === ORIGIN) return
      this.pull([...event.keysChanged])
    }
    const onFiles = (event: Y.YMapEvent<StoredFile>) => {
      if (event.transaction.origin === ORIGIN) return
      this.loadFiles([...event.keysChanged])
    }
    this.elements.observe(onElements)
    this.files.observe(onFiles)
    this.unsubscribe.push(() => this.elements.unobserve(onElements), () => this.files.unobserve(onFiles))
    if (awareness) {
      awareness.setLocalStateField('user', { id: opts.me.id, name: opts.me.name, color: opts.me.color })
      const onAwareness = () => this.showCollaborators()
      awareness.on('change', onAwareness)
      this.unsubscribe.push(() => awareness.off('change', onAwareness))
      this.showCollaborators()
    }
  }

  destroy() {
    if (this.pending) {
      clearTimeout(this.pending)
      this.flush()
    }
    for (const off of this.unsubscribe) off()
    this.awareness?.setLocalState(null)
  }

  /** The board as stored, drawn once. */
  private load() {
    const stored = [...this.elements.values()].sort(byIndex)
    const elements = restoreElements(stored, null, { repairBindings: true })
    this.excalidraw.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER })
    this.latest = elements
    this.loadFiles([...this.files.keys()])
  }

  /** Pictures the page doesn't have yet, from their stored addresses. */
  private loadFiles(ids: string[]) {
    const have = this.excalidraw.getFiles()
    const wanted = Object.fromEntries(ids.flatMap((id) => (this.files.get(id) && !have[id] ? [[id, this.files.get(id)!]] : [])))
    if (!Object.keys(wanted).length) return
    void fileData(wanted).then((files) => this.excalidraw.addFiles(files))
  }

  /** Others' changes to these elements, merged in. */
  private pull(ids: string[]) {
    const local = this.excalidraw.getSceneElementsIncludingDeleted()
    const byId = new Map(local.map((e) => [e.id, e]))
    const remote: ExcalidrawElement[] = []
    for (const id of ids) {
      const theirs = this.elements.get(id)
      if (theirs) remote.push(theirs)
      else {
        // Gone from the board: deleted here too (a newer version, so it wins).
        const mine = byId.get(id)
        if (mine && !mine.isDeleted) remote.push({ ...mine, isDeleted: true, version: mine.version + 1, versionNonce: mine.versionNonce + 1 })
      }
    }
    if (!remote.length) return
    // Restored on their own (given the local ones, restore would raise their versions to ours, and theirs would always win).
    const restored = restoreElements(remote.sort(byIndex), null, { repairBindings: false }) as unknown as Remote[]
    const merged = reconcileElements(local as readonly OrderedExcalidrawElement[], restored, this.excalidraw.getAppState())
    this.excalidraw.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER })
    this.latest = merged
  }

  /** What Excalidraw says changed; written to the board shortly, in one go. */
  changed(elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) {
    this.latest = elements
    const selection = Object.keys(appState.selectedElementIds).sort().join(',')
    if (selection !== this.lastSelection) {
      this.lastSelection = selection
      this.awareness?.setLocalStateField('selectedElementIds', appState.selectedElementIds)
    }
    if (!this.opts.canEdit) return
    this.storeFiles(elements, files)
    if (!this.pending) this.pending = setTimeout(() => this.flush(), FLUSH_MS)
  }

  private flush() {
    this.pending = null
    const writes: ExcalidrawElement[] = []
    const deletes: string[] = []
    for (const el of this.latest) {
      const stored = this.elements.get(el.id)
      if (el.isDeleted) {
        if (stored) deletes.push(el.id)
        continue
      }
      if (!stored || stored.version !== el.version || stored.versionNonce !== el.versionNonce) writes.push(el)
    }
    if (!writes.length && !deletes.length) return
    this.doc.transact(() => {
      // A copy: Excalidraw changes its element objects in place (a picture's file id, a drag), and the
      // map keeps what it is given, so storing the object itself would hide every later change.
      for (const el of writes) this.elements.set(el.id, structuredClone(el))
      for (const id of deletes) this.elements.delete(id)
    }, ORIGIN)
  }

  /** A picture someone added: stored in the space, then its address goes on the board. */
  private storeFiles(elements: readonly ExcalidrawElement[], files: BinaryFiles) {
    for (const el of elements) {
      if (el.type !== 'image' || el.isDeleted || !el.fileId) continue
      const id = el.fileId
      const file = files[id]
      if (this.files.has(id) || this.uploading.has(id) || !file?.dataURL.startsWith('data:')) continue
      this.uploading.add(id)
      void (async () => {
        try {
          const blob = await (await fetch(file.dataURL)).blob()
          const form = new FormData()
          form.append('file', new File([blob], `picture.${file.mimeType.split('/')[1]?.replace('svg+xml', 'svg') ?? 'png'}`, { type: file.mimeType }))
          const stored = await api.post<{ url: string }>(`/spaces/${this.opts.spaceId}/uploads`, form)
          this.doc.transact(() => this.files.set(id, { mimeType: file.mimeType, url: stored.url }), ORIGIN)
        } finally {
          this.uploading.delete(id)
        }
      })()
    }
  }

  /** Where this person's pointer is, for everyone else (a few times a second). */
  pointer(payload: { pointer: { x: number; y: number; tool: 'pointer' | 'laser' }; button: 'down' | 'up' }) {
    if (!this.awareness) return
    const now = performance.now()
    if (now - this.lastPointer < 40) return
    this.lastPointer = now
    this.awareness.setLocalStateField('pointer', payload.pointer)
    this.awareness.setLocalStateField('button', payload.button)
  }

  /** Everyone else on the board, with their cursor, name and selection; an agent writing too. */
  private showCollaborators() {
    if (!this.awareness) return
    const collaborators = new Map<SocketId, Collaborator>()
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.awareness!.clientID) return
      const user = state.user as { id?: string; name?: string; color?: string } | undefined
      if (!user?.name) return
      collaborators.set(String(clientId) as SocketId, {
        id: user.id,
        username: user.name,
        color: { background: user.color ?? '#3764e0', stroke: user.color ?? '#3764e0' },
        pointer: state.pointer,
        button: state.button,
        selectedElementIds: state.selectedElementIds,
      })
    })
    this.excalidraw.updateScene({ collaborators })
  }
}

/**
 * Stored pictures as Excalidraw takes them: a picture's address stands in for its data URL, except
 * an SVG, which Excalidraw reads from a data URL to clean it before drawing.
 */
export async function fileData(files: Record<string, StoredFile>): Promise<BinaryFileData[]> {
  return Promise.all(
    Object.entries(files).map(async ([id, f]) => {
      let dataURL = f.url
      if (f.mimeType === 'image/svg+xml') {
        try {
          const bytes = new Uint8Array(await (await fetch(f.url)).arrayBuffer())
          dataURL = `data:image/svg+xml;base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`
        } catch {
          // Left as its address: Excalidraw shows it as a picture that did not load.
        }
      }
      return { id: id as BinaryFileData['id'], mimeType: f.mimeType as BinaryFileData['mimeType'], dataURL: dataURL as BinaryFileData['dataURL'], created: Date.now() }
    }),
  )
}

const byIndex = (a: ExcalidrawElement, b: ExcalidrawElement) => ((a.index ?? '') < (b.index ?? '') ? -1 : (a.index ?? '') > (b.index ?? '') ? 1 : a.id < b.id ? -1 : 1)
