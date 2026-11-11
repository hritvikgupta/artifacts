/* tslint:disable */
/* eslint-disable */

/**
 * One document on one canvas.
 */
export class WordEditor {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * An agent is about to change the document (`what`: its name): the steps that follow are
     * shown being built by the swarm of cursors.
     */
    agent_step(what: string): void;
    /**
     * Applies steps someone else made (JSON array), in order after any queued before.
     */
    apply(steps_json: string, author?: string | null, hash?: string | null): void;
    destroy(): void;
    /**
     * Shows this document (a .docx) instead of the current one. `hash` is the server's hash of it.
     */
    load(bytes: Uint8Array, hash?: string | null): void;
    constructor();
    /**
     * `f()` when a viewer or commenter tried to change the document (it was taken back).
     */
    onBlocked(f: Function): void;
    /**
     * `f(quote, figure)` when the person asks WordCraft for a new comment (Review › New Comment,
     * the comment button, right-click): the page starts a Folio comment on the selected words, or
     * on the selected figure (JSON as for `onSelection`, or empty), instead.
     */
    onComment(f: Function): void;
    /**
     * `f()` when the person opens WordCraft's File page (the File tab, Alt+F, Ctrl+O, Ctrl+P):
     * the page opens its own menu (downloads) instead, and WordCraft's page never shows.
     */
    onFile(f: Function): void;
    /**
     * `f(reason)` when this copy no longer matches the server's and must be reloaded.
     */
    onMismatch(f: Function): void;
    /**
     * `f(quote, mark, figure)` whenever the selection changes: the selected words (empty for a
     * caret or a figure), the index in the marks of the comment the caret or selection is in, or
     * -1, and the selected figure (JSON `{ index, kind, name, key, n }`, or empty).
     */
    onSelection(f: Function): void;
    /**
     * `f(stepsJson, hashAfter)` for every batch of steps this person makes.
     */
    onSteps(f: Function): void;
    /**
     * `f(rect)` whenever the selected words (or figure) move on the canvas, for the page's ask box:
     * `{ x, y, w, h }`, the part of the selection in view (as WordCraft places its mini toolbar) in
     * CSS pixels from the canvas's top-left; null for a caret, while a menu or dialog is open and
     * while the pointer is held down (words being selected).
     */
    onTarget(f: Function): void;
    /**
     * Selects the figure `key` and `n` name, and scrolls to it.
     */
    selectFigure(key: string, n: number): void;
    /**
     * Selects these words (the first place they are) and scrolls to them.
     */
    select(quote: string): void;
    /**
     * The name comments and tracked changes are signed with.
     */
    setAuthor(name: string): void;
    /**
     * The comments to highlight (JSON `[{ quote, active? }]`), replacing the last set.
     */
    setMarks(marks_json: string): void;
    setReadOnly(read_only: boolean): void;
    /**
     * The document's name, shown in WordCraft's title bar.
     */
    setTitle(title: string): void;
    /**
     * Starts WordCraft on `canvas`; resolves once it runs.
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
    readonly __wbg_wordeditor_free: (a: number, b: number) => void;
    readonly start_module: () => void;
    readonly wordeditor_agent_step: (a: number, b: number, c: number) => void;
    readonly wordeditor_apply: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly wordeditor_destroy: (a: number) => void;
    readonly wordeditor_load: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wordeditor_new: () => number;
    readonly wordeditor_onBlocked: (a: number, b: any) => void;
    readonly wordeditor_onComment: (a: number, b: any) => void;
    readonly wordeditor_onFile: (a: number, b: any) => void;
    readonly wordeditor_onMismatch: (a: number, b: any) => void;
    readonly wordeditor_onSelection: (a: number, b: any) => void;
    readonly wordeditor_onSteps: (a: number, b: any) => void;
    readonly wordeditor_onTarget: (a: number, b: any) => void;
    readonly wordeditor_select: (a: number, b: number, c: number) => void;
    readonly wordeditor_selectFigure: (a: number, b: number, c: number, d: number) => void;
    readonly wordeditor_setAuthor: (a: number, b: number, c: number) => void;
    readonly wordeditor_setMarks: (a: number, b: number, c: number) => [number, number];
    readonly wordeditor_setReadOnly: (a: number, b: number) => void;
    readonly wordeditor_setTitle: (a: number, b: number, c: number) => void;
    readonly wordeditor_start: (a: number, b: any) => any;
    readonly wordeditor_verify: (a: number, b: number, c: number) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h00e84a97f109b819: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h376f209e406543f9: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h376f209e406543f9_25: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h376f209e406543f9_26: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h376f209e406543f9_27: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h0d61e5639b3fb639: (a: number, b: number) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__hc6512892a71cca70: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__hc6512892a71cca70_24: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h79bdddd1cb613d6d: (a: number, b: number) => void;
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
