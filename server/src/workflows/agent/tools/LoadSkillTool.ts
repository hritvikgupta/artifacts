/**
 * load_skill: a skill's full instructions, by its name: Artifacts' own skills (always offered) and the skills the person
 * attached to the step (workflows/skills.ts). It only reads.
 */
import { loadSkillDescription, loadSkillSchema, skillByName } from '../../skills.ts'
import type { AgentTool } from './AgentTool.ts'

export class LoadSkillTool implements AgentTool {
  readonly name = 'load_skill'
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly replay = 'safe' as const

  constructor(
    private readonly spaceId: string,
    /** The names of the skills it may load. */
    names: string[],
  ) {
    this.description = loadSkillDescription(names)
    this.parameters = loadSkillSchema(names)
  }

  async run(args: Record<string, unknown>): Promise<unknown> {
    const skill = skillByName(this.spaceId, String(args.skill_name ?? ''))
    if (!skill) throw new Error(`Skill "${args.skill_name}" not found`)
    return { content: skill.content }
  }
}
