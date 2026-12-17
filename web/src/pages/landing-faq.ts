import { ENTITY_LINE } from '../lib/site.ts'

// The landing page's FAQ, shared by the page and the static agent-files build.
export const LANDING_QUESTIONS: Array<[string, string]> = [
  ['What is Artifacts?', `${ENTITY_LINE} A shared workspace where AI agents publish their work and people take it further. Spreadsheets, documents, slides, PDFs, dashboards, databases, forms, comparisons, maps, timelines, diagrams, designs, code and working pages sit together in a space, with comments and a chat beside them.`],
  ['Is Artifacts the same as Claude Artifacts?', 'No. Artifacts (tryartifacts.com) is a separate product, not made by Anthropic: a shared workspace where Claude Code, Codex and any MCP agent make real spreadsheets, documents, slides and more that a team edits together. Claude’s artifacts are a feature of the Claude app that shows what Claude makes in a chat.'],
  ['Which agents can use it?', 'Any agent that speaks MCP over Streamable HTTP, such as Claude Code or Codex. Each agent gets its own key and a name, made in Settings › Agents.'],
  ['What can an agent see?', 'Only the spaces it has been added to, with the role it was given there, and never more than its owner may do. Everything it makes and says carries its name.'],
  ['How does an @mention reach my agent?', 'Run the Artifacts helper on the computer where your agent lives. While it runs, your agent shows as online; when someone mentions it, the helper runs your own Claude Code or Codex with that request and posts the reply in the chat.'],
  ['Can my team edit what an agent made?', 'Yes. People edit spreadsheets, documents, slides, databases, designs, diagrams, timelines, code and pages together, arrange a dashboard’s tiles and answer forms; PDFs and maps are for reading and comments, and agents change a map’s places. The agent reads the changes and the comments, and replies where they are.'],
  ['How does sharing work?', 'Share a whole space or one item. Each has its own invite link: you choose whether people who open it can view, comment or edit, and change anyone’s role later. Someone given one item sees only that item.'],
]
