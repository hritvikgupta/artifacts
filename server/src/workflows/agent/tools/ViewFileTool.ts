/** view_file: shows the model one of the pictures among the Agent's files (files/AgentFiles.ts). It only reads. */
import type { Picture } from '../files/AgentFiles.ts'
import type { AgentTool } from './AgentTool.ts'
import { ToolAnswer } from './ToolAnswer.ts'

export class ViewFileTool implements AgentTool {
  readonly name = 'view_file'
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly replay = 'safe' as const

  constructor(private readonly pictures: Picture[]) {
    this.description = `Look at one of your files that is a picture: ${pictures.map((p) => `"${p.name}"`).join(', ')}.`
    this.parameters = { type: 'object', properties: { name: { type: 'string', enum: pictures.map((p) => p.name), description: "The picture's name." } }, required: ['name'], additionalProperties: false }
  }

  async run(args: Record<string, unknown>): Promise<unknown> {
    const picture = this.pictures.find((p) => p.name === args.name)
    if (!picture) throw new Error(`There is no picture "${args.name}" among your files.`)
    return new ToolAnswer(`${picture.name} (${picture.mimeType})`, [picture])
  }
}
