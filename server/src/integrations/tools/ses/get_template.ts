// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/get_template.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { SESGetTemplateParams, SESGetTemplateResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const getTemplateTool: InternalToolConfig<SESGetTemplateParams, SESGetTemplateResponse> = {
  id: 'ses_get_template',
  name: 'SES Get Template',
  description: 'Retrieve the content and details of an SES email template',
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
      description: 'Name of the template to retrieve',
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
      throw new Error(data.error || 'Failed to get template')
    }

    return {
      success: true,
      output: {
        templateName: data.templateName ?? '',
        subjectPart: data.subjectPart ?? '',
        textPart: data.textPart ?? null,
        htmlPart: data.htmlPart ?? null,
      },
    }
  },

  outputs: {
    templateName: { type: 'string', description: 'Name of the template' },
    subjectPart: { type: 'string', description: 'Subject line of the template' },
    textPart: {
      type: 'string',
      description: 'Plain text body of the template',
      optional: true,
    },
    htmlPart: {
      type: 'string',
      description: 'HTML body of the template',
      optional: true,
    },
  },
}
