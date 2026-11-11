/* tslint:disable */
/* eslint-disable */

export class Deck {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Adds a font (TTF/OTF bytes) that slides are drawn with. Returns the number of faces added.
     */
    static addFont(bytes: Uint8Array): number;
    /**
     * Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
     */
    apply(steps_json: string, author: string): string;
    /**
     * A new presentation with one title slide.
     */
    static blank(title: string): Deck;
    /**
     * Runs one of DeckCraft's MCP tools (`inspect_slide`, `add_slide`, `add_shape`, `set_text`,
     * `run_command`, `render_slide`, …) with JSON arguments, signed by `author`.
     * Returns `{ result, isError, steps, hash }`; `result` is the MCP content (text, or an image).
     */
    callTool(name: string, args_json: string, author: string): string;
    /**
     * What would look wrong to an audience, slide by slide: text running out of its box, shapes
     * off the slide, placeholders left empty, and DeckCraft's accessibility check (a slide without
     * a title, a picture without alternative text, text too faint against its background).
     * `[{ slide, shape?, name?, issue }]` with 0-based slide indexes.
     */
    checks(): string;
    /**
     * Where `quote` is on slide `index` (0-based): in shape `shape`, or the first shape with text
     * that has it. `{ shape, from: [para, ch], to: [para, ch], quote }` (the words as they are on
     * the slide), or null.
     */
    findText(index: number, shape: number | null | undefined, quote: string): string | undefined;
    /**
     * A presentation read from a file: DeckCraft's own, a .pptx, or an outline (.txt, .md); the
     * format follows `name`'s extension when the bytes don't say.
     */
    static fromBytes(bytes: Uint8Array, name: string, title: string): Deck;
    hash(): string;
    /**
     * DeckCraft's MCP tool definitions (name, description, inputSchema), as JSON.
     * DeckCraft's own instructions to agents: what its MCP server answers `initialize` with.
     */
    static instructions(): string;
    /**
     * Runs a command that only reads (`document.inspect`, `slide.inspect`, `review.accessibility`…)
     * and returns its answer as JSON. The server's place stays put.
     */
    query(command: string, params_json: string): string;
    /**
     * One slide as a PNG at `scale` pixels per point (1 = 960×540 for 16:9).
     */
    renderSlide(index: number, scale: number): Uint8Array;
    /**
     * The presentation as a file: `deckcraft` (exact, what a browser loads), `pptx`, `pdf`, `outline`.
     */
    save(format: string): Uint8Array;
    /**
     * The slides in order: `[{ index, id, title, hidden }]`.
     */
    slides(): string;
    static toolDefinitions(): string;
}

export function start(): void;
