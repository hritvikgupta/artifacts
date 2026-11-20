// From Sim (github.com/simstudioai/sim, apps/sim/tools/dynamodb/get.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { DynamoDBGetParams, DynamoDBGetResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const getTool: InternalToolConfig<DynamoDBGetParams, DynamoDBGetResponse> = {
  id: 'dynamodb_get',
  name: 'DynamoDB Get',
  description: 'Get an item from a DynamoDB table by primary key',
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
    tableName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'DynamoDB table name (e.g., "Users", "Orders")',
    },
    key: {
      type: 'json',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Primary key of the item to retrieve (e.g., {"pk": "USER#123"} or {"pk": "ORDER#456", "sk": "ITEM#789"})',
    },
    consistentRead: {
      type: 'boolean',
      required: false,
      visibility: 'user-or-llm',
      description: 'Use strongly consistent read',
    },
    projectionExpression: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Attributes to retrieve (e.g., "pk, #name, email"). Returns all attributes if omitted',
    },
    expressionAttributeNames: {
      type: 'json',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Attribute name mappings for reserved words used in projectionExpression (e.g., {"#name": "name"})',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      tableName: params.tableName,
      key: params.key,
      ...(params.consistentRead !== undefined && { consistentRead: params.consistentRead }),
      ...(params.projectionExpression && { projectionExpression: params.projectionExpression }),
      ...(params.projectionExpression &&
        params.expressionAttributeNames && {
          expressionAttributeNames: params.expressionAttributeNames,
        }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'DynamoDB get failed')
    }

    return {
      success: true,
      output: {
        message: data.message || 'Item retrieved successfully',
        item: data.item,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    item: { type: 'json', description: 'Retrieved item', optional: true },
  },
}
