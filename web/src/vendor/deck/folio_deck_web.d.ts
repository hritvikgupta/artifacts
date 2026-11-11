/* tslint:disable */
/* eslint-disable */

/**
 * One presentation on one canvas.
 */
export class DeckEditor {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Adds a font (TTF/OTF bytes) that slides are drawn with, for every deck on the page. Returns
     * the number of faces added.
     */
    static addFont(bytes: Uint8Array): number;
    /**
     * Applies steps someone else made (JSON array), in order after any queued before.
     */
    agent_step(): void;
    /**
     * Applies steps someone else made (JSON array), in order after any queued before.
     */
    apply(steps_json: string, author?: string | null, hash?: string | null): void;
    destroy(): void;
    /**
     * Fonts were added after the deck was shown: it is drawn again with them.
     */
    fontsChanged(): void;
    /**
     * The font families a deck file's text uses (with the metric twin of each Office font), as
     * JSON: what to add before loading it.
     */
    static fontsNeeded(bytes: Uint8Array): string;
    /**
     * Shows this presentation (DeckCraft's file) instead of the current one. `hash` is the server's hash of it.
     */
    load(bytes: Uint8Array, hash?: string | null): void;
    constructor();
    /**
     * `f()` when a viewer or commenter tried to change the presentation (it was taken back).
     */
    onBlocked(f: Function): void;
    /**
     * `f()` when the person asks DeckCraft for a new comment (Review tab, Insert tab, right-click):
     * the page starts a Folio comment on the selection instead.
     */
    onComment(f: Function): void;
    /**
     * `f()` when the person opens DeckCraft's comments pane: the page shows Folio's comments instead.
     */
    onComments(f: Function): void;
    /**
     * `f()` when the person opens DeckCraft's File page (the File tab, Home, Alt+F, Print): the
     * page opens its own menu (downloads) instead, and DeckCraft's page never shows.
     */
    onFile(f: Function): void;
    /**
     * `f(reason)` when this copy no longer matches the server's and must be reloaded.
     */
    onMismatch(f: Function): void;
    /**
     * `f(slideIndex, slideId, shapeId, label, text, cells)` whenever the current slide, the selected
     * shape or the text selection changes: `shapeId` and `label` are null when no shape is
     * selected; `text` is `{ from: [para, ch], to: [para, ch], quote }` while text in the shape
     * is being edited (`quote` empty for a caret), else null; `cells` is `{ from: [row, col], to:
     * [row, col], text }` (0-based, `text` the first cell's) for selected table cells, else null.
     */
    onSelection(f: Function): void;
    /**
     * `f(showing)` when the slide show starts (`true`) and ends (`false`), so the page can fill the screen with it.
     */
    onShow(f: Function): void;
    /**
     * `f(stepsJson, hashAfter)` for every batch of steps this person makes.
     */
    onSteps(f: Function): void;
    /**
     * `f(rect)` whenever the selected shape moves on the canvas, for the page's ask box: `{ x, y,
     * w, h }`, the part of the shape in view in CSS pixels from the canvas's top-left; null when no
     * shape is selected or it is out of view, and while a menu is open, the pointer is held down
     * (a shape being dragged) or a slide show runs.
     */
    onTarget(f: Function): void;
    /**
     * Starts the slide show at slide `from` (0-based) on this canvas; Esc ends it.
     */
    present(from: number): void;
    /**
     * Goes to the slide `slide_id` and selects the shape `shape` on it, if given.
     */
    select(slide_id: number, shape?: number | null): void;
    /**
     * The name changes and DeckCraft's own records are signed with.
     */
    setAuthor(name: string): void;
    /**
     * The comments to outline (JSON `[{ slideId, shape?, active? }]`), replacing the last set.
     */
    setMarks(marks_json: string): void;
    setReadOnly(read_only: boolean): void;
    /**
     * The deck's name, for DeckCraft's title bar.
     */
    setTitle(title: string): void;
    /**
     * Starts DeckCraft on `canvas`; resolves once it runs.
     */
    start(canvas: HTMLCanvasElement): Promise<any>;
    /**
     * Checks this copy against the server's hash after this person's own steps, once the steps
     * queued before it have run (and before any queued after it).
     */
    verify(hash: string): void;
}

export function start_module(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_deckeditor_free: (a: number, b: number) => void;
    readonly deckeditor_addFont: (a: number, b: number) => number;
    readonly deckeditor_agent_step: (a: number) => void;
    readonly deckeditor_apply: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly deckeditor_destroy: (a: number) => void;
    readonly deckeditor_fontsChanged: (a: number) => void;
    readonly deckeditor_fontsNeeded: (a: number, b: number) => [number, number];
    readonly deckeditor_load: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly deckeditor_new: () => number;
    readonly deckeditor_onBlocked: (a: number, b: any) => void;
    readonly deckeditor_onComment: (a: number, b: any) => void;
    readonly deckeditor_onComments: (a: number, b: any) => void;
    readonly deckeditor_onFile: (a: number, b: any) => void;
    readonly deckeditor_onMismatch: (a: number, b: any) => void;
    readonly deckeditor_onSelection: (a: number, b: any) => void;
    readonly deckeditor_onShow: (a: number, b: any) => void;
    readonly deckeditor_onSteps: (a: number, b: any) => void;
    readonly deckeditor_onTarget: (a: number, b: any) => void;
    readonly deckeditor_present: (a: number, b: number) => void;
    readonly deckeditor_select: (a: number, b: number, c: number) => void;
    readonly deckeditor_setAuthor: (a: number, b: number, c: number) => void;
    readonly deckeditor_setMarks: (a: number, b: number, c: number) => [number, number];
    readonly deckeditor_setReadOnly: (a: number, b: number) => void;
    readonly deckeditor_setTitle: (a: number, b: number, c: number) => void;
    readonly deckeditor_start: (a: number, b: any) => any;
    readonly deckeditor_verify: (a: number, b: number, c: number) => void;
    readonly start_module: () => void;
    readonly wasm_bindgen__convert__closures_____invoke__h476f441f9c01a34c: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h9c86a4cd8ca5bd5b: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h9c86a4cd8ca5bd5b_30: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h9c86a4cd8ca5bd5b_31: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h9c86a4cd8ca5bd5b_32: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h1e169506d23c5f22: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h1e169506d23c5f22_29: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h793b902a921db632: (a: number, b: number) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__he8d981785af5cf71: (a: number, b: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
