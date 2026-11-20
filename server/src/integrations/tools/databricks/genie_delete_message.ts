// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_delete_message.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksGenieMessageParams,
  DatabricksGenieSuccessResponse,
} from './types.ts'
import {
  databricksUrl,
  GENIE_MESSAGE_PARAMS,
  genieMessagePath,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const genieDeleteMessageTool: ToolConfig<
  DatabricksGenieMessageParams,
  DatabricksGenieSuccessResponse
> = {
  id: 'databricks_genie_delete_message',
  name: 'Databricks Genie Delete Message',
  description: 'Delete a message from a Genie conversation.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,

  params: GENIE_MESSAGE_PARAMS,

  request: {
    url: (params) => databricksUrl(params.host, genieMessagePath(params)),
    method: 'DELETE',
    headers: (params) => ({
      Accept: 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    }),
  },

  transformResponse: async (response: Response) => {
    if (!response.ok) {
      throw new Error(await readDatabricksError(response, 'Failed to delete Genie message'))
    }

    return {
      success: true,
      output: { success: true },
    }
  },

  outputs: {
    success: { type: 'boolean', description: 'Whether the message was deleted' },
  },
}
