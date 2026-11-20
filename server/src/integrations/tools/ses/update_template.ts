// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/update_template.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { SESUpdateTemplateParams, SESUpdateTemplateResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const updateTemplateTool: InternalToolConfig<
  SESUpdateTemplateParams,
  SESUpdateTemplateResponse
> = {
  id: 'ses_update_template',
  name: 'SES Update Template',
  description: 'Update the subject, HTML, and text content of an existing SES email template',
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
      description: 'The name of the template to update',
    },
    subjectPart: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The subject line of the template',
    },
    htmlPart: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'The HTML body of the template',
    },
    textPart: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'The plain text body of the template',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      templateName: params.templateName,
      subjectPart: params.subjectPart,
      htmlPart: params.htmlPart,
      textPart: params.textPart,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to update template')
    }

    return {
      success: true,
      output: {
        message: data.message ?? '',
      },
    }
  },

  outputs: {
    message: { type: 'string', description: 'Confirmation message' },
  },
}
