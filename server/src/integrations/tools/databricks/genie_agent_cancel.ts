// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_agent_cancel.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksGenieAgentCancelParams,
  DatabricksGenieGetMessageResponse,
} from './types.ts'
import { GENIE_MESSAGE_OUTPUT_PROPERTIES } from './types.ts'
import {
  databricksUrl,
  GENIE_SPACE_PARAMS,
  genieAgentPath,
  mapGenieMessage,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'
import { safeUrlPathSegment } from '../../kit/url-path.ts'

export const genieAgentCancelTool: ToolConfig<
  DatabricksGenieAgentCancelParams,
  DatabricksGenieGetMessageResponse
> = {
  id: 'databricks_genie_agent_cancel',
  name: 'Databricks Genie Agent Cancel',
  description:
    'Cancel an in-flight Genie agent response using the response ID returned by the agent stream.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...GENIE_SPACE_PARAMS,
    conversationId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Agent conversation identifier',
    },
    responseId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Response ID from the response.created stream event',
    },
  },
  request: {
    url: (params) =>
      databricksUrl(
        params.host,
        `${genieAgentPath(params.spaceId)}/conversations/${safeUrlPathSegment(params.conversationId, 'conversationId')}/responses/${safeUrlPathSegment(params.responseId, 'responseId')}/cancel`
      ),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: () => ({}),
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to cancel Genie agent response'))
    return { success: true, output: mapGenieMessage(await response.json()) }
  },
  outputs: GENIE_MESSAGE_OUTPUT_PROPERTIES,
}
