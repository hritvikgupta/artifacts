/** A picture a tool shows the model, beside its text (a file the Agent was given). */
export type ToolImage = { data: string; mimeType: string }

/** A tool's answer that shows the model pictures beside its text (view_file's). */
export class ToolAnswer {
  constructor(
    readonly text: string,
    readonly images: ToolImage[],
  ) {}
}
