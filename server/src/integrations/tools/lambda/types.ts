// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/types.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  AwsLambdaAddPermissionRequest,
  AwsLambdaAddPermissionResponse,
} from '../../contracts/aws/lambda-add-permission.ts'
import type {
  AwsLambdaCreateAliasRequest,
  AwsLambdaCreateAliasResponse,
} from '../../contracts/aws/lambda-create-alias.ts'
import type {
  AwsLambdaCreateEventSourceMappingRequest,
  AwsLambdaCreateEventSourceMappingResponse,
} from '../../contracts/aws/lambda-create-event-source-mapping.ts'
import type {
  AwsLambdaCreateFunctionRequest,
  AwsLambdaCreateFunctionResponse,
} from '../../contracts/aws/lambda-create-function.ts'
import type {
  AwsLambdaCreateFunctionUrlConfigRequest,
  AwsLambdaCreateFunctionUrlConfigResponse,
} from '../../contracts/aws/lambda-create-function-url-config.ts'
import type {
  AwsLambdaDeleteAliasRequest,
  AwsLambdaDeleteAliasResponse,
} from '../../contracts/aws/lambda-delete-alias.ts'
import type {
  AwsLambdaDeleteEventSourceMappingRequest,
  AwsLambdaDeleteEventSourceMappingResponse,
} from '../../contracts/aws/lambda-delete-event-source-mapping.ts'
import type {
  AwsLambdaDeleteFunctionRequest,
  AwsLambdaDeleteFunctionResponse,
} from '../../contracts/aws/lambda-delete-function.ts'
import type {
  AwsLambdaDeleteFunctionConcurrencyRequest,
  AwsLambdaDeleteFunctionConcurrencyResponse,
} from '../../contracts/aws/lambda-delete-function-concurrency.ts'
import type {
  AwsLambdaDeleteFunctionEventInvokeConfigRequest,
  AwsLambdaDeleteFunctionEventInvokeConfigResponse,
} from '../../contracts/aws/lambda-delete-function-event-invoke-config.ts'
import type {
  AwsLambdaDeleteFunctionUrlConfigRequest,
  AwsLambdaDeleteFunctionUrlConfigResponse,
} from '../../contracts/aws/lambda-delete-function-url-config.ts'
import type {
  AwsLambdaDeleteProvisionedConcurrencyConfigRequest,
  AwsLambdaDeleteProvisionedConcurrencyConfigResponse,
} from '../../contracts/aws/lambda-delete-provisioned-concurrency-config.ts'
import type {
  AwsLambdaGetAccountSettingsRequest,
  AwsLambdaGetAccountSettingsResponse,
} from '../../contracts/aws/lambda-get-account-settings.ts'
import type {
  AwsLambdaGetAliasRequest,
  AwsLambdaGetAliasResponse,
} from '../../contracts/aws/lambda-get-alias.ts'
import type {
  AwsLambdaGetEventSourceMappingRequest,
  AwsLambdaGetEventSourceMappingResponse,
} from '../../contracts/aws/lambda-get-event-source-mapping.ts'
import type {
  AwsLambdaGetFunctionRequest,
  AwsLambdaGetFunctionResponse,
} from '../../contracts/aws/lambda-get-function.ts'
import type {
  AwsLambdaGetFunctionConcurrencyRequest,
  AwsLambdaGetFunctionConcurrencyResponse,
} from '../../contracts/aws/lambda-get-function-concurrency.ts'
import type {
  AwsLambdaGetFunctionConfigurationRequest,
  AwsLambdaGetFunctionConfigurationResponse,
} from '../../contracts/aws/lambda-get-function-configuration.ts'
import type {
  AwsLambdaGetFunctionEventInvokeConfigRequest,
  AwsLambdaGetFunctionEventInvokeConfigResponse,
} from '../../contracts/aws/lambda-get-function-event-invoke-config.ts'
import type {
  AwsLambdaGetFunctionRecursionConfigRequest,
  AwsLambdaGetFunctionRecursionConfigResponse,
} from '../../contracts/aws/lambda-get-function-recursion-config.ts'
import type {
  AwsLambdaGetFunctionUrlConfigRequest,
  AwsLambdaGetFunctionUrlConfigResponse,
} from '../../contracts/aws/lambda-get-function-url-config.ts'
import type {
  AwsLambdaGetLayerVersionRequest,
  AwsLambdaGetLayerVersionResponse,
} from '../../contracts/aws/lambda-get-layer-version.ts'
import type {
  AwsLambdaGetPolicyRequest,
  AwsLambdaGetPolicyResponse,
} from '../../contracts/aws/lambda-get-policy.ts'
import type {
  AwsLambdaGetProvisionedConcurrencyConfigRequest,
  AwsLambdaGetProvisionedConcurrencyConfigResponse,
} from '../../contracts/aws/lambda-get-provisioned-concurrency-config.ts'
import type {
  AwsLambdaGetRuntimeManagementConfigRequest,
  AwsLambdaGetRuntimeManagementConfigResponse,
} from '../../contracts/aws/lambda-get-runtime-management-config.ts'
import type {
  AwsLambdaInvokeRequest,
  AwsLambdaInvokeResponse,
} from '../../contracts/aws/lambda-invoke.ts'
import type {
  AwsLambdaListAliasesRequest,
  AwsLambdaListAliasesResponse,
} from '../../contracts/aws/lambda-list-aliases.ts'
import type {
  AwsLambdaListEventSourceMappingsRequest,
  AwsLambdaListEventSourceMappingsResponse,
} from '../../contracts/aws/lambda-list-event-source-mappings.ts'
import type {
  AwsLambdaListFunctionEventInvokeConfigsRequest,
  AwsLambdaListFunctionEventInvokeConfigsResponse,
} from '../../contracts/aws/lambda-list-function-event-invoke-configs.ts'
import type {
  AwsLambdaListFunctionUrlConfigsRequest,
  AwsLambdaListFunctionUrlConfigsResponse,
} from '../../contracts/aws/lambda-list-function-url-configs.ts'
import type {
  AwsLambdaListFunctionsRequest,
  AwsLambdaListFunctionsResponse,
} from '../../contracts/aws/lambda-list-functions.ts'
import type {
  AwsLambdaListLayerVersionsRequest,
  AwsLambdaListLayerVersionsResponse,
} from '../../contracts/aws/lambda-list-layer-versions.ts'
import type {
  AwsLambdaListLayersRequest,
  AwsLambdaListLayersResponse,
} from '../../contracts/aws/lambda-list-layers.ts'
import type {
  AwsLambdaListProvisionedConcurrencyConfigsRequest,
  AwsLambdaListProvisionedConcurrencyConfigsResponse,
} from '../../contracts/aws/lambda-list-provisioned-concurrency-configs.ts'
import type {
  AwsLambdaListTagsRequest,
  AwsLambdaListTagsResponse,
} from '../../contracts/aws/lambda-list-tags.ts'
import type {
  AwsLambdaListVersionsByFunctionRequest,
  AwsLambdaListVersionsByFunctionResponse,
} from '../../contracts/aws/lambda-list-versions-by-function.ts'
import type {
  AwsLambdaPublishVersionRequest,
  AwsLambdaPublishVersionResponse,
} from '../../contracts/aws/lambda-publish-version.ts'
import type {
  AwsLambdaPutFunctionConcurrencyRequest,
  AwsLambdaPutFunctionConcurrencyResponse,
} from '../../contracts/aws/lambda-put-function-concurrency.ts'
import type {
  AwsLambdaPutFunctionEventInvokeConfigRequest,
  AwsLambdaPutFunctionEventInvokeConfigResponse,
} from '../../contracts/aws/lambda-put-function-event-invoke-config.ts'
import type {
  AwsLambdaPutFunctionRecursionConfigRequest,
  AwsLambdaPutFunctionRecursionConfigResponse,
} from '../../contracts/aws/lambda-put-function-recursion-config.ts'
import type {
  AwsLambdaPutProvisionedConcurrencyConfigRequest,
  AwsLambdaPutProvisionedConcurrencyConfigResponse,
} from '../../contracts/aws/lambda-put-provisioned-concurrency-config.ts'
import type {
  AwsLambdaPutRuntimeManagementConfigRequest,
  AwsLambdaPutRuntimeManagementConfigResponse,
} from '../../contracts/aws/lambda-put-runtime-management-config.ts'
import type {
  AwsLambdaRemovePermissionRequest,
  AwsLambdaRemovePermissionResponse,
} from '../../contracts/aws/lambda-remove-permission.ts'
import type {
  AwsLambdaTagResourceRequest,
  AwsLambdaTagResourceResponse,
} from '../../contracts/aws/lambda-tag-resource.ts'
import type {
  AwsLambdaUntagResourceRequest,
  AwsLambdaUntagResourceResponse,
} from '../../contracts/aws/lambda-untag-resource.ts'
import type {
  AwsLambdaUpdateAliasRequest,
  AwsLambdaUpdateAliasResponse,
} from '../../contracts/aws/lambda-update-alias.ts'
import type {
  AwsLambdaUpdateEventSourceMappingRequest,
  AwsLambdaUpdateEventSourceMappingResponse,
} from '../../contracts/aws/lambda-update-event-source-mapping.ts'
import type {
  AwsLambdaUpdateFunctionCodeRequest,
  AwsLambdaUpdateFunctionCodeResponse,
} from '../../contracts/aws/lambda-update-function-code.ts'
import type {
  AwsLambdaUpdateFunctionConfigurationRequest,
  AwsLambdaUpdateFunctionConfigurationResponse,
} from '../../contracts/aws/lambda-update-function-configuration.ts'
import type {
  AwsLambdaUpdateFunctionUrlConfigRequest,
  AwsLambdaUpdateFunctionUrlConfigResponse,
} from '../../contracts/aws/lambda-update-function-url-config.ts'
import type { ToolResponse } from '../../kit/types.ts'

/**
 * Credential params every Lambda tool declares. The tool's `operation.input` renames
 * these onto the `region`/`accessKeyId`/`secretAccessKey` fields the contract expects.
 */
interface LambdaConnectionParams {
  awsRegion: string
  awsAccessKeyId: string
  awsSecretAccessKey: string
}

export interface LambdaInvokeParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaInvokeRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaInvokeResponse extends ToolResponse {
  output: AwsLambdaInvokeResponse['output']
}

export interface LambdaListFunctionsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListFunctionsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListFunctionsResponse extends ToolResponse {
  output: AwsLambdaListFunctionsResponse['output']
}

export interface LambdaGetFunctionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetFunctionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetFunctionResponse extends ToolResponse {
  output: AwsLambdaGetFunctionResponse['output']
}

export interface LambdaGetFunctionConfigurationParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetFunctionConfigurationRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetFunctionConfigurationResponse extends ToolResponse {
  output: AwsLambdaGetFunctionConfigurationResponse['output']
}

export interface LambdaCreateFunctionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaCreateFunctionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaCreateFunctionResponse extends ToolResponse {
  output: AwsLambdaCreateFunctionResponse['output']
}

export interface LambdaUpdateFunctionCodeParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaUpdateFunctionCodeRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaUpdateFunctionCodeResponse extends ToolResponse {
  output: AwsLambdaUpdateFunctionCodeResponse['output']
}

export interface LambdaUpdateFunctionConfigurationParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaUpdateFunctionConfigurationRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaUpdateFunctionConfigurationResponse extends ToolResponse {
  output: AwsLambdaUpdateFunctionConfigurationResponse['output']
}

export interface LambdaDeleteFunctionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaDeleteFunctionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaDeleteFunctionResponse extends ToolResponse {
  output: AwsLambdaDeleteFunctionResponse['output']
}

export interface LambdaPublishVersionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaPublishVersionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaPublishVersionResponse extends ToolResponse {
  output: AwsLambdaPublishVersionResponse['output']
}

export interface LambdaListVersionsByFunctionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListVersionsByFunctionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListVersionsByFunctionResponse extends ToolResponse {
  output: AwsLambdaListVersionsByFunctionResponse['output']
}

export interface LambdaCreateAliasParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaCreateAliasRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaCreateAliasResponse extends ToolResponse {
  output: AwsLambdaCreateAliasResponse['output']
}

export interface LambdaGetAliasParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetAliasRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetAliasResponse extends ToolResponse {
  output: AwsLambdaGetAliasResponse['output']
}

export interface LambdaUpdateAliasParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaUpdateAliasRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaUpdateAliasResponse extends ToolResponse {
  output: AwsLambdaUpdateAliasResponse['output']
}

export interface LambdaDeleteAliasParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaDeleteAliasRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaDeleteAliasResponse extends ToolResponse {
  output: AwsLambdaDeleteAliasResponse['output']
}

export interface LambdaListAliasesParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListAliasesRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListAliasesResponse extends ToolResponse {
  output: AwsLambdaListAliasesResponse['output']
}

export interface LambdaAddPermissionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaAddPermissionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaAddPermissionResponse extends ToolResponse {
  output: AwsLambdaAddPermissionResponse['output']
}

export interface LambdaRemovePermissionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaRemovePermissionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaRemovePermissionResponse extends ToolResponse {
  output: AwsLambdaRemovePermissionResponse['output']
}

export interface LambdaGetPolicyParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetPolicyRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetPolicyResponse extends ToolResponse {
  output: AwsLambdaGetPolicyResponse['output']
}

export interface LambdaCreateEventSourceMappingParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaCreateEventSourceMappingRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaCreateEventSourceMappingResponse extends ToolResponse {
  output: AwsLambdaCreateEventSourceMappingResponse['output']
}

export interface LambdaGetEventSourceMappingParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetEventSourceMappingRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetEventSourceMappingResponse extends ToolResponse {
  output: AwsLambdaGetEventSourceMappingResponse['output']
}

export interface LambdaUpdateEventSourceMappingParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaUpdateEventSourceMappingRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaUpdateEventSourceMappingResponse extends ToolResponse {
  output: AwsLambdaUpdateEventSourceMappingResponse['output']
}

export interface LambdaDeleteEventSourceMappingParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaDeleteEventSourceMappingRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaDeleteEventSourceMappingResponse extends ToolResponse {
  output: AwsLambdaDeleteEventSourceMappingResponse['output']
}

export interface LambdaListEventSourceMappingsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListEventSourceMappingsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListEventSourceMappingsResponse extends ToolResponse {
  output: AwsLambdaListEventSourceMappingsResponse['output']
}

export interface LambdaGetFunctionConcurrencyParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetFunctionConcurrencyRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetFunctionConcurrencyResponse extends ToolResponse {
  output: AwsLambdaGetFunctionConcurrencyResponse['output']
}

export interface LambdaPutFunctionConcurrencyParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaPutFunctionConcurrencyRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaPutFunctionConcurrencyResponse extends ToolResponse {
  output: AwsLambdaPutFunctionConcurrencyResponse['output']
}

export interface LambdaDeleteFunctionConcurrencyParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaDeleteFunctionConcurrencyRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaDeleteFunctionConcurrencyResponse extends ToolResponse {
  output: AwsLambdaDeleteFunctionConcurrencyResponse['output']
}

export interface LambdaGetProvisionedConcurrencyConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaGetProvisionedConcurrencyConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaGetProvisionedConcurrencyConfigResponse extends ToolResponse {
  output: AwsLambdaGetProvisionedConcurrencyConfigResponse['output']
}

export interface LambdaPutProvisionedConcurrencyConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaPutProvisionedConcurrencyConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaPutProvisionedConcurrencyConfigResponse extends ToolResponse {
  output: AwsLambdaPutProvisionedConcurrencyConfigResponse['output']
}

export interface LambdaDeleteProvisionedConcurrencyConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaDeleteProvisionedConcurrencyConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaDeleteProvisionedConcurrencyConfigResponse extends ToolResponse {
  output: AwsLambdaDeleteProvisionedConcurrencyConfigResponse['output']
}

export interface LambdaListProvisionedConcurrencyConfigsParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaListProvisionedConcurrencyConfigsRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaListProvisionedConcurrencyConfigsResponse extends ToolResponse {
  output: AwsLambdaListProvisionedConcurrencyConfigsResponse['output']
}

export interface LambdaCreateFunctionUrlConfigParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaCreateFunctionUrlConfigRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaCreateFunctionUrlConfigResponse extends ToolResponse {
  output: AwsLambdaCreateFunctionUrlConfigResponse['output']
}

export interface LambdaGetFunctionUrlConfigParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetFunctionUrlConfigRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetFunctionUrlConfigResponse extends ToolResponse {
  output: AwsLambdaGetFunctionUrlConfigResponse['output']
}

export interface LambdaUpdateFunctionUrlConfigParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaUpdateFunctionUrlConfigRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaUpdateFunctionUrlConfigResponse extends ToolResponse {
  output: AwsLambdaUpdateFunctionUrlConfigResponse['output']
}

export interface LambdaDeleteFunctionUrlConfigParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaDeleteFunctionUrlConfigRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaDeleteFunctionUrlConfigResponse extends ToolResponse {
  output: AwsLambdaDeleteFunctionUrlConfigResponse['output']
}

export interface LambdaListFunctionUrlConfigsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListFunctionUrlConfigsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListFunctionUrlConfigsResponse extends ToolResponse {
  output: AwsLambdaListFunctionUrlConfigsResponse['output']
}

export interface LambdaGetFunctionEventInvokeConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaGetFunctionEventInvokeConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaGetFunctionEventInvokeConfigResponse extends ToolResponse {
  output: AwsLambdaGetFunctionEventInvokeConfigResponse['output']
}

export interface LambdaPutFunctionEventInvokeConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaPutFunctionEventInvokeConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaPutFunctionEventInvokeConfigResponse extends ToolResponse {
  output: AwsLambdaPutFunctionEventInvokeConfigResponse['output']
}

export interface LambdaDeleteFunctionEventInvokeConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaDeleteFunctionEventInvokeConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaDeleteFunctionEventInvokeConfigResponse extends ToolResponse {
  output: AwsLambdaDeleteFunctionEventInvokeConfigResponse['output']
}

export interface LambdaListFunctionEventInvokeConfigsParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaListFunctionEventInvokeConfigsRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaListFunctionEventInvokeConfigsResponse extends ToolResponse {
  output: AwsLambdaListFunctionEventInvokeConfigsResponse['output']
}

export interface LambdaListLayersParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListLayersRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListLayersResponse extends ToolResponse {
  output: AwsLambdaListLayersResponse['output']
}

export interface LambdaListLayerVersionsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListLayerVersionsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListLayerVersionsResponse extends ToolResponse {
  output: AwsLambdaListLayerVersionsResponse['output']
}

export interface LambdaGetLayerVersionParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetLayerVersionRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetLayerVersionResponse extends ToolResponse {
  output: AwsLambdaGetLayerVersionResponse['output']
}

export interface LambdaListTagsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaListTagsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaListTagsResponse extends ToolResponse {
  output: AwsLambdaListTagsResponse['output']
}

export interface LambdaTagResourceParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaTagResourceRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaTagResourceResponse extends ToolResponse {
  output: AwsLambdaTagResourceResponse['output']
}

export interface LambdaUntagResourceParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaUntagResourceRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaUntagResourceResponse extends ToolResponse {
  output: AwsLambdaUntagResourceResponse['output']
}

export interface LambdaGetAccountSettingsParams
  extends LambdaConnectionParams,
    Omit<AwsLambdaGetAccountSettingsRequest, 'region' | 'accessKeyId' | 'secretAccessKey'> {}

export interface LambdaGetAccountSettingsResponse extends ToolResponse {
  output: AwsLambdaGetAccountSettingsResponse['output']
}

export interface LambdaGetFunctionRecursionConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaGetFunctionRecursionConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaGetFunctionRecursionConfigResponse extends ToolResponse {
  output: AwsLambdaGetFunctionRecursionConfigResponse['output']
}

export interface LambdaPutFunctionRecursionConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaPutFunctionRecursionConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaPutFunctionRecursionConfigResponse extends ToolResponse {
  output: AwsLambdaPutFunctionRecursionConfigResponse['output']
}

export interface LambdaGetRuntimeManagementConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaGetRuntimeManagementConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaGetRuntimeManagementConfigResponse extends ToolResponse {
  output: AwsLambdaGetRuntimeManagementConfigResponse['output']
}

export interface LambdaPutRuntimeManagementConfigParams
  extends LambdaConnectionParams,
    Omit<
      AwsLambdaPutRuntimeManagementConfigRequest,
      'region' | 'accessKeyId' | 'secretAccessKey'
    > {}

export interface LambdaPutRuntimeManagementConfigResponse extends ToolResponse {
  output: AwsLambdaPutRuntimeManagementConfigResponse['output']
}
