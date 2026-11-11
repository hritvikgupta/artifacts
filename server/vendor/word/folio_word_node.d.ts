/* tslint:disable */
/* eslint-disable */

export class Doc {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
     */
    apply(steps_json: string, author: string): string;
    /**
     * A new blank document.
     */
    static blank(): Doc;
    /**
     * Runs one of WordCraft's MCP tools (`inspect_document`, `get_text`, `select_text`,
     * `type_text`, `execute`, `batch`, `render_page`, `list_commands`) with JSON arguments,
     * signed by `author`. Returns `{ result, isError, steps, hash }`; `result` is the MCP content
     * (text, or an image).
     */
    callTool(name: string, args_json: string, author: string): string;
    /**
     * The pictures, charts, diagrams, shapes, text boxes and groups in the body, in reading order
     * (JSON `[{ index, kind, name, key, n }]`, see `folio_word_sync::Figure`).
     */
    figures(): string;
    /**
     * A document read from a file: a .docx, or what `name`'s extension says (.md, .html, .txt,
     * .odt, .rtf, .doc).
     */
    static fromBytes(bytes: Uint8Array, name: string): Doc;
    hash(): string;
    /**
     * WordCraft's own instructions to agents: what its MCP server answers `initialize` with.
     */
    static instructions(): string;
    /**
     * The document as a file: `docx` (what Folio stores and a browser loads), `pdf`, `odt`,
     * `rtf`, `html`, `md`, `txt`.
     */
    save(format: string): Uint8Array;
    /**
     * The document's plain text.
     */
    text(): string;
    /**
     * WordCraft's MCP tool definitions that work in Folio (name, description, inputSchema), as JSON.
     */
    static toolDefinitions(): string;
}

export function start(): void;
