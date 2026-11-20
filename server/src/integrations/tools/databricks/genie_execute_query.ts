// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_execute_query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import {
  type DatabricksGenieAttachmentParams,
  type DatabricksGenieQueryResultResponse,
  GENIE_QUERY_RESULT_OUTPUTS,
} from './types.ts'
import {
  databricksErrorMessage,
  databricksUrl,
  GENIE_QUERY_ATTACHMENT_PARAMS,
  genieAttachmentPath,
  mapStatementResult,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const genieExecuteQueryTool: ToolConfig<
  DatabricksGenieAttachmentParams,
  DatabricksGenieQueryResultResponse
> = {
  id: 'databricks_genie_execute_query',
  name: 'Databricks Genie Execute Query',
  description:
    "Re-run the SQL query Genie generated for a message. Use this when the message's query result has expired (status QUERY_RESULT_EXPIRED). If the returned status is PENDING or RUNNING, fetch the rows afterwards with Get Genie Query Result.",
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,

  params: GENIE_QUERY_ATTACHMENT_PARAMS,

  request: {
    url: (params) => databricksUrl(params.host, `${genieAttachmentPath(params)}/execute-query`),
    method: 'POST',
    headers: (params) => ({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    }),
    body: () => ({}),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(databricksErrorMessage(data, 'Failed to execute Genie query'))
    }

    return {
      success: true,
      output: mapStatementResult(data.statement_response),
    }
  },

  outputs: GENIE_QUERY_RESULT_OUTPUTS,
}
