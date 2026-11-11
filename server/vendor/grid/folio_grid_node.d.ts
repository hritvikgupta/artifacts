/* tslint:disable */
/* eslint-disable */

export class Book {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
     */
    apply(steps_json: string, author: string): string;
    /**
     * An empty workbook with one tab.
     */
    static blank(title: string): Book;
    /**
     * Runs one of GridCraft's MCP tools (`read_range`, `write_range`, `format_range`,
     * `insert_chart`, `execute_command`, …) with JSON arguments, signed by `author`, on the tab
     * `tab` (the first when not given) with `selection` selected ("B2:D9", several areas with
     * commas): what has no range of its own (a chart, an object, frozen panes, a command on the
     * selection) acts there. The server's own place comes back afterwards.
     * Returns `{ result, isError, steps, hash }`.
     */
    callTool(name: string, args_json: string, author: string, tab?: string | null, selection?: string | null): string;
    /**
     * Text people see cut off, by GridCraft's width estimate (the server has no fonts; a browser
     * measures exactly): `[{ tab, cell, text, need, have, blocked_by }]`.
     */
    clipped(): string;
    /**
     * A workbook read from GridCraft's JSON or an XLSX file.
     */
    static fromBytes(bytes: Uint8Array, title: string): Book;
    /**
     * A workbook read from a file someone brought: the format follows `name`'s extension (.xlsx,
     * .xlsm, .xls, .xlsb, .ods, .csv, .tsv, .txt).
     */
    static fromFile(bytes: Uint8Array, name: string, title: string): Book;
    /**
     * A workbook read from an XLSX file.
     */
    static fromXlsx(bytes: Uint8Array, title: string): Book;
    hash(): string;
    /**
     * GridCraft's MCP tool definitions (name, description, inputSchema), as JSON.
     * GridCraft's own instructions to agents: what its MCP server answers `initialize` with.
     */
    static instructions(): string;
    /**
     * The charts, pictures, shapes and slicers: `[{ tab, kind, id, label, at }]`.
     */
    objects(): string;
    /**
     * The tabs: `[{ name, index }]`.
     */
    tabs(): string;
    /**
     * One tab as CSV, its cells as they are displayed (the first tab when `sheet` is not given).
     */
    toCsv(sheet?: string | null): Uint8Array;
    /**
     * One tab as a web page (GridCraft's Save as Web Page): its cells as displayed, with their
     * formatting, and its pictures and charts at their anchors.
     */
    toHtml(sheet: string): string;
    /**
     * GridCraft's JSON of the workbook, an exact copy for a browser to load.
     */
    toJson(): Uint8Array;
    toXlsx(): Uint8Array;
    static toolDefinitions(): string;
}

export function start(): void;
