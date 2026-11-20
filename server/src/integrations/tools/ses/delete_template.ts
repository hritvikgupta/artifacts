// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/delete_template.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { SESDeleteTemplateParams, SESDeleteTemplateResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const deleteTemplateTool: InternalToolConfig<
  SESDeleteTemplateParams,
  SESDeleteTemplateResponse
> = {
  id: 'ses_delete_template',
  name: 'SES Delete Template',
  description: 'Delete an existing SES email template',
  version: '1.0.0',
  oauth: AWS_CREDENTIAL_OAUTH,

  params: {
    region: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS region (e.g., us-east-1)',
    },
    accessKeyId: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS access key ID',
    },
    secretAccessKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS secret access key',
    },
    templateName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Name of the template to delete',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      templateName: params.templateName,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete template')
    }

    return {
      success: true,
      output: {
        message: data.message ?? 'Template deleted successfully',
      },
    }
  },

  outputs: {
    message: { type: 'string', description: 'Confirmation message for the deleted template' },
  },
}
