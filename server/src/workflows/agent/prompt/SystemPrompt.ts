/**
 * The Agent's system message: the base prompt (base-prompt.ts), then the skills attached to the step with how to load
 * and use them, then Artifacts' MCP server's own guide (the instructions every outside agent gets when it connects),
 * then Artifacts' own skills it may load.
 */
import { skillsSystemPromptSection } from '../../skills.ts'
import { BASE_PROMPT } from './base-prompt.ts'

/** A skill as the prompt names it: its name and what it is for. */
export type SkillLine = { name: string; description: string }

export class SystemPrompt {
  constructor(
    private readonly o: {
      /** Artifacts' MCP guide (its server's instructions). */
      guide: string
      /** Artifacts' own skills, always offered. */
      builtin: SkillLine[]
      /** The skills the person attached to this step (the Agent block's Skills field: the space's own skills). */
      attached?: SkillLine[]
      /** The workflow run's computer, when it has one: its folder. */
      computer?: { root: string }
    },
  ) {}

  text(): string {
    return [BASE_PROMPT, this.attachedSkills(), this.computer(), this.o.guide ? `## Artifacts' guide (from its MCP server)\n\n${this.o.guide}` : '', skillsSystemPromptSection(this.o.builtin).trim()].filter(Boolean).join('\n\n')
  }

  /** The run's computer: what it is, its folder, and how the Agent works in it. */
  private computer(): string {
    const c = this.o.computer
    if (!c) return ''
    return [
      '## Your computer',
      'This run has one computer, shared by every step of the workflow: a Linux machine (Debian, with bash, python3, pip, node, npm, git, curl and rg) where the steps before you may have left files, and where the steps after you find what you leave.',
      `- The run's folder is ${c.root}: your working directory, where the run's files are kept. read, write and edit open any file of the computer (a relative path starts in this folder); bash runs commands, starting in this folder. Install what a task needs (pip install, npm install).`,
      '- Do the processing there: keep data in files in the run\'s folder, run scripts on them, check what they produce. Then put what the task asks for into your artifacts with Artifacts\' tools, or into your answer.',
      '- In your answer, name the files a later step needs, by their path.',
      '- "Your computer" in the message below lists what is in the folder now. The workflow\'s files, and the files given to this step, are in files/.',
    ].join('\n')
  }

  /** The attached skills, each by its name and what it is for, with how to load them, when and how to use them. */
  private attachedSkills(): string {
    const skills = this.o.attached ?? []
    if (!skills.length) return ''
    return [
      '## Skills attached to this step',
      'The person who built this workflow attached these skills to this step: they are their instructions for how this step is done.',
      '- How to load one: call load_skill with skill_name set to its name, exactly as written below. It returns the skill\'s full instructions.',
      '- When: load every one of them before you start the task, before any other tool call. Load each once.',
      '- How to use one: read it whole, then follow it in every part of the task it covers: its steps, its rules, its checks and what it says your answer holds.',
      '',
      ...skills.map((s) => `- ${s.name}: ${s.description}`),
    ].join('\n')
  }
}
