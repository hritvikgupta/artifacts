// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_download_visualization.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksGenieAttachmentParams,
  DatabricksGenieDownloadVisualizationResponse,
} from './types.ts'
import {
  databricksUrl,
  GENIE_MESSAGE_PARAMS,
  GENIE_READ_RETRY,
  genieAttachmentPath,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const genieDownloadVisualizationTool: ToolConfig<
  DatabricksGenieAttachmentParams,
  DatabricksGenieDownloadVisualizationResponse
> = {
  id: 'databricks_genie_download_visualization',
  name: 'Databricks Genie Download Visualization',
  description:
    'Download a chart Genie generated as a PNG image, for example to post it to Slack. The message must be COMPLETED and asked with visualization enabled. Not supported on Private Link workspaces.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,

  params: {
    ...GENIE_MESSAGE_PARAMS,
    attachmentId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The visualization attachment ID (visualizations[].attachmentId)',
    },
  },

  request: {
    url: (params) =>
      databricksUrl(params.host, `${genieAttachmentPath(params)}/download-visualization`),
    method: 'GET',
    headers: (params) => ({
      Accept: 'application/octet-stream',
      Authorization: `Bearer ${params.apiKey}`,
    }),
    responseType: 'binary',
    retry: GENIE_READ_RETRY,
  },

  transformResponse: async (response: Response, params) => {
    const buffer = Buffer.from(await response.arrayBuffer())
    const attachmentId = params?.attachmentId.trim() || 'visualization'

    return {
      success: true,
      output: {
        file: {
          name: `genie-visualization-${attachmentId}.png`,
          mimeType: 'image/png',
          data: buffer,
          size: buffer.length,
        },
      },
    }
  },

  outputs: {
    file: {
      type: 'file',
      description: 'Rendered chart image (PNG) stored in execution files',
    },
  },
}
