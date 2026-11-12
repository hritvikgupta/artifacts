/* tslint:disable */
/* eslint-disable */

/**
 * One spreadsheet on one canvas.
 */
export class GridSheet {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Gives GridCraft the font file for one of its roles ("ui", "ui-bold", "cell", "cell-bold",
     * "cell-italic", "cell-bold-italic", "serif", "mono"): a page has no system fonts for it to
     * find. Call it before `start`. False for another role or a file that is not a font.
     */
    static addFont(role: string, bytes: Uint8Array): boolean;
    /**
     * An agent is about to change the sheet: the steps that follow are shown being built by the
     * swarm of cursors.
     */
    agent_step(): void;
    /**
     * Applies steps someone else made (JSON array), in order after any queued before.
     */
    apply(steps_json: string, author?: string | null, hash?: string | null): void;
    /**
     * The answer to [`Self::request_clipped`] (JSON `[{ tab, cell, text, need, have, blocked_by }]`), once there.
     */
    clipped(): string | undefined;
    destroy(): void;
    /**
     * Shows this workbook (XLSX bytes) instead of the current one. `hash` is the server's hash of it.
     */
    load(bytes: Uint8Array, hash?: string | null): void;
    constructor();
    /**
     * `f()` when the person asks GridCraft for a new comment or note (right-click, Review tab,
     * shortcut): the page starts a Folio comment on the selection instead.
     */
    onComment(f: Function): void;
    /**
     * `f(reason)` when this copy no longer matches the server's and must be reloaded.
     */
    onMismatch(f: Function): void;
    /**
     * `f(sheetName, range, object)` whenever the selection changes: `range` is the selected cell or
     * area ("B4", "B4:D9"), `object` the selected chart, picture, shape or slicer
     * (`{ kind, id, label }`) or null.
     */
    onSelection(f: Function): void;
    /**
     * `f(stepsJson, hashAfter)` for every batch of steps this person makes.
     */
    onSteps(f: Function): void;
    /**
     * `f(rect)` whenever the selected cells (or chart, picture, shape) move on the canvas, for the
     * page's ask box: `{ x, y, w, h }`, the part in view in CSS pixels from the canvas's top-left;
     * null while a cell is being typed in, a menu is open or the pointer is held down.
     */
    onTarget(f: Function): void;
    /**
     * Asks for the text cells people see cut off, measured with GridCraft's fonts; [`Self::clipped`]
     * has the answer after a frame or two.
     */
    requestClipped(): void;
    /**
     * Selects the chart, picture, shape or slicer `id` on the tab `sheet` and scrolls to it.
     */
    selectObject(sheet: string, id: number): void;
    /**
     * Selects `range` ("B4", "B4:D9") on the tab `sheet` and scrolls to it.
     */
    select(sheet: string, range: string): void;
    /**
     * The name notes and comments made here are signed with.
     */
    setAuthor(name: string): void;
    /**
     * The comments to highlight (JSON `[{ tab, range?, object?, active? }]`), replacing the last set.
     */
    setMarks(marks_json: string): void;
    setReadOnly(read_only: boolean): void;
    /**
     * Folds the ribbon to its tab names, or opens it again.
     */
    setRibbonCollapsed(collapsed: boolean): void;
    /**
     * Starts GridCraft on `canvas`; resolves once it runs.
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
    readonly __wbg_gridsheet_free: (a: number, b: number) => void;
    readonly gridsheet_addFont: (a: number, b: number, c: number, d: number) => number;
    readonly gridsheet_agent_step: (a: number) => void;
    readonly gridsheet_apply: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly gridsheet_clipped: (a: number) => [number, number];
    readonly gridsheet_destroy: (a: number) => void;
    readonly gridsheet_load: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly gridsheet_new: () => number;
    readonly gridsheet_onComment: (a: number, b: any) => void;
    readonly gridsheet_onMismatch: (a: number, b: any) => void;
    readonly gridsheet_onSelection: (a: number, b: any) => void;
    readonly gridsheet_onSteps: (a: number, b: any) => void;
    readonly gridsheet_onTarget: (a: number, b: any) => void;
    readonly gridsheet_requestClipped: (a: number) => void;
    readonly gridsheet_select: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly gridsheet_selectObject: (a: number, b: number, c: number, d: number) => void;
    readonly gridsheet_setAuthor: (a: number, b: number, c: number) => void;
    readonly gridsheet_setMarks: (a: number, b: number, c: number) => [number, number];
    readonly gridsheet_setReadOnly: (a: number, b: number) => void;
    readonly gridsheet_setRibbonCollapsed: (a: number, b: number) => void;
    readonly gridsheet_start: (a: number, b: any) => any;
    readonly gridsheet_verify: (a: number, b: number, c: number) => void;
    readonly start_module: () => void;
    readonly wasm_bindgen__convert__closures_____invoke__h00e84a97f109b819: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h2e0918a0bada7365: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h2e0918a0bada7365_26: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h2e0918a0bada7365_27: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__h2e0918a0bada7365_28: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__hac85eeb2dddfcddf: (a: number, b: number) => [number, number];
    readonly wasm_bindgen__convert__closures_____invoke__hc1c713ec4f1c7123: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__hc1c713ec4f1c7123_25: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h7d217596255b082c: (a: number, b: number) => void;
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
