// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_get_query_result.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import {
  type DatabricksGenieAttachmentParams,
  type DatabricksGenieQueryResultResponse,
  GENIE_QUERY_RESULT_OUTPUTS,
} from './types.ts'
import {
  databricksErrorMessage,
  databricksUrl,
  GENIE_QUERY_ATTACHMENT_PARAMS,
  GENIE_READ_RETRY,
  genieAttachmentPath,
  mapStatementResult,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const genieGetQueryResultTool: ToolConfig<
  DatabricksGenieAttachmentParams,
  DatabricksGenieQueryResultResponse
> = {
  id: 'databricks_genie_get_query_result',
  name: 'Databricks Genie Get Query Result',
  description:
    'Get the rows returned by the SQL query Genie generated for a message. Available once the message is EXECUTING_QUERY or COMPLETED.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,

  params: GENIE_QUERY_ATTACHMENT_PARAMS,

  request: {
    url: (params) => databricksUrl(params.host, `${genieAttachmentPath(params)}/query-result`),
    method: 'GET',
    headers: (params) => ({
      Accept: 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    }),
    retry: GENIE_READ_RETRY,
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(databricksErrorMessage(data, 'Failed to get Genie query result'))
    }

    return {
      success: true,
      output: mapStatementResult(data.statement_response),
    }
  },

  outputs: GENIE_QUERY_RESULT_OUTPUTS,
}
