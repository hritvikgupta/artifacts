// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/create_template.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { SESCreateTemplateParams, SESCreateTemplateResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const createTemplateTool: InternalToolConfig<
  SESCreateTemplateParams,
  SESCreateTemplateResponse
> = {
  id: 'ses_create_template',
  name: 'SES Create Template',
  description: 'Create a new SES email template for use with templated email sending',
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
      description: 'Unique name for the email template',
    },
    subjectPart: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Subject line template (supports {{variable}} substitution)',
    },
    textPart: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Plain text version of the template body',
    },
    htmlPart: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'HTML version of the template body',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      templateName: params.templateName,
      subjectPart: params.subjectPart,
      textPart: params.textPart,
      htmlPart: params.htmlPart,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to create template')
    }

    return {
      success: true,
      output: {
        message: data.message ?? 'Template created successfully',
      },
    }
  },

  outputs: {
    message: { type: 'string', description: 'Confirmation message for the created template' },
  },
}
