// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/lambda/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { getErrorMessage } from '../../kit/errors.ts'
import type { AnyApiRouteContract, ContractBody } from '../../kit/contracts.ts'
import { awsLambdaAddPermissionContract } from '../../contracts/aws/lambda-add-permission.ts'
import { awsLambdaCreateAliasContract } from '../../contracts/aws/lambda-create-alias.ts'
import { awsLambdaCreateEventSourceMappingContract } from '../../contracts/aws/lambda-create-event-source-mapping.ts'
import { awsLambdaCreateFunctionContract } from '../../contracts/aws/lambda-create-function.ts'
import { awsLambdaCreateFunctionUrlConfigContract } from '../../contracts/aws/lambda-create-function-url-config.ts'
import { awsLambdaDeleteAliasContract } from '../../contracts/aws/lambda-delete-alias.ts'
import { awsLambdaDeleteEventSourceMappingContract } from '../../contracts/aws/lambda-delete-event-source-mapping.ts'
import { awsLambdaDeleteFunctionContract } from '../../contracts/aws/lambda-delete-function.ts'
import { awsLambdaDeleteFunctionConcurrencyContract } from '../../contracts/aws/lambda-delete-function-concurrency.ts'
import { awsLambdaDeleteFunctionEventInvokeConfigContract } from '../../contracts/aws/lambda-delete-function-event-invoke-config.ts'
import { awsLambdaDeleteFunctionUrlConfigContract } from '../../contracts/aws/lambda-delete-function-url-config.ts'
import { awsLambdaDeleteProvisionedConcurrencyConfigContract } from '../../contracts/aws/lambda-delete-provisioned-concurrency-config.ts'
import { awsLambdaGetAccountSettingsContract } from '../../contracts/aws/lambda-get-account-settings.ts'
import { awsLambdaGetAliasContract } from '../../contracts/aws/lambda-get-alias.ts'
import { awsLambdaGetEventSourceMappingContract } from '../../contracts/aws/lambda-get-event-source-mapping.ts'
import { awsLambdaGetFunctionContract } from '../../contracts/aws/lambda-get-function.ts'
import { awsLambdaGetFunctionConcurrencyContract } from '../../contracts/aws/lambda-get-function-concurrency.ts'
import { awsLambdaGetFunctionConfigurationContract } from '../../contracts/aws/lambda-get-function-configuration.ts'
import { awsLambdaGetFunctionEventInvokeConfigContract } from '../../contracts/aws/lambda-get-function-event-invoke-config.ts'
import { awsLambdaGetFunctionRecursionConfigContract } from '../../contracts/aws/lambda-get-function-recursion-config.ts'
import { awsLambdaGetFunctionUrlConfigContract } from '../../contracts/aws/lambda-get-function-url-config.ts'
import { awsLambdaGetLayerVersionContract } from '../../contracts/aws/lambda-get-layer-version.ts'
import { awsLambdaGetPolicyContract } from '../../contracts/aws/lambda-get-policy.ts'
import { awsLambdaGetProvisionedConcurrencyConfigContract } from '../../contracts/aws/lambda-get-provisioned-concurrency-config.ts'
import { awsLambdaGetRuntimeManagementConfigContract } from '../../contracts/aws/lambda-get-runtime-management-config.ts'
import { awsLambdaInvokeContract } from '../../contracts/aws/lambda-invoke.ts'
import { awsLambdaListAliasesContract } from '../../contracts/aws/lambda-list-aliases.ts'
import { awsLambdaListEventSourceMappingsContract } from '../../contracts/aws/lambda-list-event-source-mappings.ts'
import { awsLambdaListFunctionEventInvokeConfigsContract } from '../../contracts/aws/lambda-list-function-event-invoke-configs.ts'
import { awsLambdaListFunctionUrlConfigsContract } from '../../contracts/aws/lambda-list-function-url-configs.ts'
import { awsLambdaListFunctionsContract } from '../../contracts/aws/lambda-list-functions.ts'
import { awsLambdaListLayerVersionsContract } from '../../contracts/aws/lambda-list-layer-versions.ts'
import { awsLambdaListLayersContract } from '../../contracts/aws/lambda-list-layers.ts'
import { awsLambdaListProvisionedConcurrencyConfigsContract } from '../../contracts/aws/lambda-list-provisioned-concurrency-configs.ts'
import { awsLambdaListTagsContract } from '../../contracts/aws/lambda-list-tags.ts'
import { awsLambdaListVersionsByFunctionContract } from '../../contracts/aws/lambda-list-versions-by-function.ts'
import { awsLambdaPublishVersionContract } from '../../contracts/aws/lambda-publish-version.ts'
import { awsLambdaPutFunctionConcurrencyContract } from '../../contracts/aws/lambda-put-function-concurrency.ts'
import { awsLambdaPutFunctionEventInvokeConfigContract } from '../../contracts/aws/lambda-put-function-event-invoke-config.ts'
import { awsLambdaPutFunctionRecursionConfigContract } from '../../contracts/aws/lambda-put-function-recursion-config.ts'
import { awsLambdaPutProvisionedConcurrencyConfigContract } from '../../contracts/aws/lambda-put-provisioned-concurrency-config.ts'
import { awsLambdaPutRuntimeManagementConfigContract } from '../../contracts/aws/lambda-put-runtime-management-config.ts'
import { awsLambdaRemovePermissionContract } from '../../contracts/aws/lambda-remove-permission.ts'
import { awsLambdaTagResourceContract } from '../../contracts/aws/lambda-tag-resource.ts'
import { awsLambdaUntagResourceContract } from '../../contracts/aws/lambda-untag-resource.ts'
import { awsLambdaUpdateAliasContract } from '../../contracts/aws/lambda-update-alias.ts'
import { awsLambdaUpdateEventSourceMappingContract } from '../../contracts/aws/lambda-update-event-source-mapping.ts'
import { awsLambdaUpdateFunctionCodeContract } from '../../contracts/aws/lambda-update-function-code.ts'
import { awsLambdaUpdateFunctionConfigurationContract } from '../../contracts/aws/lambda-update-function-configuration.ts'
import { awsLambdaUpdateFunctionUrlConfigContract } from '../../contracts/aws/lambda-update-function-url-config.ts'
import {
  executeLambdaAddPermission,
  executeLambdaCreateAlias,
  executeLambdaCreateEventSourceMapping,
  executeLambdaCreateFunction,
  executeLambdaCreateFunctionUrlConfig,
  executeLambdaDeleteAlias,
  executeLambdaDeleteEventSourceMapping,
  executeLambdaDeleteFunction,
  executeLambdaDeleteFunctionConcurrency,
  executeLambdaDeleteFunctionEventInvokeConfig,
  executeLambdaDeleteFunctionUrlConfig,
  executeLambdaDeleteProvisionedConcurrencyConfig,
  executeLambdaGetAccountSettings,
  executeLambdaGetAlias,
  executeLambdaGetEventSourceMapping,
  executeLambdaGetFunction,
  executeLambdaGetFunctionConcurrency,
  executeLambdaGetFunctionConfiguration,
  executeLambdaGetFunctionEventInvokeConfig,
  executeLambdaGetFunctionRecursionConfig,
  executeLambdaGetFunctionUrlConfig,
  executeLambdaGetLayerVersion,
  executeLambdaGetPolicy,
  executeLambdaGetProvisionedConcurrencyConfig,
  executeLambdaGetRuntimeManagementConfig,
  executeLambdaInvoke,
  executeLambdaListAliases,
  executeLambdaListEventSourceMappings,
  executeLambdaListFunctionEventInvokeConfigs,
  executeLambdaListFunctions,
  executeLambdaListFunctionUrlConfigs,
  executeLambdaListLayers,
  executeLambdaListLayerVersions,
  executeLambdaListProvisionedConcurrencyConfigs,
  executeLambdaListTags,
  executeLambdaListVersionsByFunction,
  executeLambdaPublishVersion,
  executeLambdaPutFunctionConcurrency,
  executeLambdaPutFunctionEventInvokeConfig,
  executeLambdaPutFunctionRecursionConfig,
  executeLambdaPutProvisionedConcurrencyConfig,
  executeLambdaPutRuntimeManagementConfig,
  executeLambdaRemovePermission,
  executeLambdaTagResource,
  executeLambdaUntagResource,
  executeLambdaUpdateAlias,
  executeLambdaUpdateEventSourceMapping,
  executeLambdaUpdateFunctionCode,
  executeLambdaUpdateFunctionConfiguration,
  executeLambdaUpdateFunctionUrlConfig,
} from './operations.ts'
import { parseInternalToolInput } from '../../kit/parse-input.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

async function executeOperation<C extends AnyApiRouteContract>(
  contract: C,
  input: unknown,
  execute: (input: ContractBody<C>, signal?: AbortSignal) => Promise<unknown>,
  fallbackError: string,
  signal?: AbortSignal
): Promise<Response> {
  signal?.throwIfAborted()
  const parsed = parseInternalToolInput(contract, input)
  if (!parsed.success) return parsed.response

  try {
    const result = await execute(parsed.data, signal)
    signal?.throwIfAborted()
    return Response.json(result)
  } catch (error) {
    signal?.throwIfAborted()
    return Response.json({ error: getErrorMessage(error, fallbackError) }, { status: 500 })
  }
}

export const executeLambdaTool: InternalToolOperationHandler = async ({
  toolId,
  input,
  signal,
}) => {
  signal?.throwIfAborted()
  switch (toolId) {
    case 'lambda_add_permission':
      return executeOperation(
        awsLambdaAddPermissionContract,
        input,
        executeLambdaAddPermission,
        'Failed to add Lambda permission',
        signal
      )
    case 'lambda_create_alias':
      return executeOperation(
        awsLambdaCreateAliasContract,
        input,
        executeLambdaCreateAlias,
        'Failed to create Lambda alias',
        signal
      )
    case 'lambda_create_event_source_mapping':
      return executeOperation(
        awsLambdaCreateEventSourceMappingContract,
        input,
        executeLambdaCreateEventSourceMapping,
        'Failed to create Lambda event source mapping',
        signal
      )
    case 'lambda_create_function':
      return executeOperation(
        awsLambdaCreateFunctionContract,
        input,
        executeLambdaCreateFunction,
        'Failed to create Lambda function',
        signal
      )
    case 'lambda_create_function_url_config':
      return executeOperation(
        awsLambdaCreateFunctionUrlConfigContract,
        input,
        executeLambdaCreateFunctionUrlConfig,
        'Failed to create Lambda function URL configuration',
        signal
      )
    case 'lambda_delete_alias':
      return executeOperation(
        awsLambdaDeleteAliasContract,
        input,
        executeLambdaDeleteAlias,
        'Failed to delete Lambda alias',
        signal
      )
    case 'lambda_delete_event_source_mapping':
      return executeOperation(
        awsLambdaDeleteEventSourceMappingContract,
        input,
        executeLambdaDeleteEventSourceMapping,
        'Failed to delete Lambda event source mapping',
        signal
      )
    case 'lambda_delete_function':
      return executeOperation(
        awsLambdaDeleteFunctionContract,
        input,
        executeLambdaDeleteFunction,
        'Failed to delete Lambda function',
        signal
      )
    case 'lambda_delete_function_concurrency':
      return executeOperation(
        awsLambdaDeleteFunctionConcurrencyContract,
        input,
        executeLambdaDeleteFunctionConcurrency,
        'Failed to delete Lambda function concurrency',
        signal
      )
    case 'lambda_delete_function_event_invoke_config':
      return executeOperation(
        awsLambdaDeleteFunctionEventInvokeConfigContract,
        input,
        executeLambdaDeleteFunctionEventInvokeConfig,
        'Failed to delete Lambda asynchronous invocation configuration',
        signal
      )
    case 'lambda_delete_function_url_config':
      return executeOperation(
        awsLambdaDeleteFunctionUrlConfigContract,
        input,
        executeLambdaDeleteFunctionUrlConfig,
        'Failed to delete Lambda function URL configuration',
        signal
      )
    case 'lambda_delete_provisioned_concurrency_config':
      return executeOperation(
        awsLambdaDeleteProvisionedConcurrencyConfigContract,
        input,
        executeLambdaDeleteProvisionedConcurrencyConfig,
        'Failed to delete Lambda provisioned concurrency configuration',
        signal
      )
    case 'lambda_get_account_settings':
      return executeOperation(
        awsLambdaGetAccountSettingsContract,
        input,
        executeLambdaGetAccountSettings,
        'Failed to get Lambda account settings',
        signal
      )
    case 'lambda_get_alias':
      return executeOperation(
        awsLambdaGetAliasContract,
        input,
        executeLambdaGetAlias,
        'Failed to get Lambda alias',
        signal
      )
    case 'lambda_get_event_source_mapping':
      return executeOperation(
        awsLambdaGetEventSourceMappingContract,
        input,
        executeLambdaGetEventSourceMapping,
        'Failed to get Lambda event source mapping',
        signal
      )
    case 'lambda_get_function':
      return executeOperation(
        awsLambdaGetFunctionContract,
        input,
        executeLambdaGetFunction,
        'Failed to get Lambda function',
        signal
      )
    case 'lambda_get_function_concurrency':
      return executeOperation(
        awsLambdaGetFunctionConcurrencyContract,
        input,
        executeLambdaGetFunctionConcurrency,
        'Failed to get Lambda function concurrency',
        signal
      )
    case 'lambda_get_function_configuration':
      return executeOperation(
        awsLambdaGetFunctionConfigurationContract,
        input,
        executeLambdaGetFunctionConfiguration,
        'Failed to get Lambda function configuration',
        signal
      )
    case 'lambda_get_function_event_invoke_config':
      return executeOperation(
        awsLambdaGetFunctionEventInvokeConfigContract,
        input,
        executeLambdaGetFunctionEventInvokeConfig,
        'Failed to get Lambda asynchronous invocation configuration',
        signal
      )
    case 'lambda_get_function_recursion_config':
      return executeOperation(
        awsLambdaGetFunctionRecursionConfigContract,
        input,
        executeLambdaGetFunctionRecursionConfig,
        'Failed to get Lambda function recursion configuration',
        signal
      )
    case 'lambda_get_function_url_config':
      return executeOperation(
        awsLambdaGetFunctionUrlConfigContract,
        input,
        executeLambdaGetFunctionUrlConfig,
        'Failed to get Lambda function URL configuration',
        signal
      )
    case 'lambda_get_layer_version':
      return executeOperation(
        awsLambdaGetLayerVersionContract,
        input,
        executeLambdaGetLayerVersion,
        'Failed to get Lambda layer version',
        signal
      )
    case 'lambda_get_policy':
      return executeOperation(
        awsLambdaGetPolicyContract,
        input,
        executeLambdaGetPolicy,
        'Failed to get Lambda function policy',
        signal
      )
    case 'lambda_get_provisioned_concurrency_config':
      return executeOperation(
        awsLambdaGetProvisionedConcurrencyConfigContract,
        input,
        executeLambdaGetProvisionedConcurrencyConfig,
        'Failed to get Lambda provisioned concurrency configuration',
        signal
      )
    case 'lambda_get_runtime_management_config':
      return executeOperation(
        awsLambdaGetRuntimeManagementConfigContract,
        input,
        executeLambdaGetRuntimeManagementConfig,
        'Failed to get Lambda runtime management configuration',
        signal
      )
    case 'lambda_invoke':
      return executeOperation(
        awsLambdaInvokeContract,
        input,
        executeLambdaInvoke,
        'Failed to invoke Lambda function',
        signal
      )
    case 'lambda_list_aliases':
      return executeOperation(
        awsLambdaListAliasesContract,
        input,
        executeLambdaListAliases,
        'Failed to list Lambda aliases',
        signal
      )
    case 'lambda_list_event_source_mappings':
      return executeOperation(
        awsLambdaListEventSourceMappingsContract,
        input,
        executeLambdaListEventSourceMappings,
        'Failed to list Lambda event source mappings',
        signal
      )
    case 'lambda_list_function_event_invoke_configs':
      return executeOperation(
        awsLambdaListFunctionEventInvokeConfigsContract,
        input,
        executeLambdaListFunctionEventInvokeConfigs,
        'Failed to list Lambda asynchronous invocation configurations',
        signal
      )
    case 'lambda_list_function_url_configs':
      return executeOperation(
        awsLambdaListFunctionUrlConfigsContract,
        input,
        executeLambdaListFunctionUrlConfigs,
        'Failed to list Lambda function URL configurations',
        signal
      )
    case 'lambda_list_functions':
      return executeOperation(
        awsLambdaListFunctionsContract,
        input,
        executeLambdaListFunctions,
        'Failed to list Lambda functions',
        signal
      )
    case 'lambda_list_layer_versions':
      return executeOperation(
        awsLambdaListLayerVersionsContract,
        input,
        executeLambdaListLayerVersions,
        'Failed to list Lambda layer versions',
        signal
      )
    case 'lambda_list_layers':
      return executeOperation(
        awsLambdaListLayersContract,
        input,
        executeLambdaListLayers,
        'Failed to list Lambda layers',
        signal
      )
    case 'lambda_list_provisioned_concurrency_configs':
      return executeOperation(
        awsLambdaListProvisionedConcurrencyConfigsContract,
        input,
        executeLambdaListProvisionedConcurrencyConfigs,
        'Failed to list Lambda provisioned concurrency configurations',
        signal
      )
    case 'lambda_list_tags':
      return executeOperation(
        awsLambdaListTagsContract,
        input,
        executeLambdaListTags,
        'Failed to list Lambda tags',
        signal
      )
    case 'lambda_list_versions_by_function':
      return executeOperation(
        awsLambdaListVersionsByFunctionContract,
        input,
        executeLambdaListVersionsByFunction,
        'Failed to list Lambda function versions',
        signal
      )
    case 'lambda_publish_version':
      return executeOperation(
        awsLambdaPublishVersionContract,
        input,
        executeLambdaPublishVersion,
        'Failed to publish Lambda function version',
        signal
      )
    case 'lambda_put_function_concurrency':
      return executeOperation(
        awsLambdaPutFunctionConcurrencyContract,
        input,
        executeLambdaPutFunctionConcurrency,
        'Failed to set Lambda function concurrency',
        signal
      )
    case 'lambda_put_function_event_invoke_config':
      return executeOperation(
        awsLambdaPutFunctionEventInvokeConfigContract,
        input,
        executeLambdaPutFunctionEventInvokeConfig,
        'Failed to set Lambda asynchronous invocation configuration',
        signal
      )
    case 'lambda_put_function_recursion_config':
      return executeOperation(
        awsLambdaPutFunctionRecursionConfigContract,
        input,
        executeLambdaPutFunctionRecursionConfig,
        'Failed to set Lambda function recursion configuration',
        signal
      )
    case 'lambda_put_provisioned_concurrency_config':
      return executeOperation(
        awsLambdaPutProvisionedConcurrencyConfigContract,
        input,
        executeLambdaPutProvisionedConcurrencyConfig,
        'Failed to set Lambda provisioned concurrency configuration',
        signal
      )
    case 'lambda_put_runtime_management_config':
      return executeOperation(
        awsLambdaPutRuntimeManagementConfigContract,
        input,
        executeLambdaPutRuntimeManagementConfig,
        'Failed to set Lambda runtime management configuration',
        signal
      )
    case 'lambda_remove_permission':
      return executeOperation(
        awsLambdaRemovePermissionContract,
        input,
        executeLambdaRemovePermission,
        'Failed to remove Lambda permission',
        signal
      )
    case 'lambda_tag_resource':
      return executeOperation(
        awsLambdaTagResourceContract,
        input,
        executeLambdaTagResource,
        'Failed to tag Lambda resource',
        signal
      )
    case 'lambda_untag_resource':
      return executeOperation(
        awsLambdaUntagResourceContract,
        input,
        executeLambdaUntagResource,
        'Failed to untag Lambda resource',
        signal
      )
    case 'lambda_update_alias':
      return executeOperation(
        awsLambdaUpdateAliasContract,
        input,
        executeLambdaUpdateAlias,
        'Failed to update Lambda alias',
        signal
      )
    case 'lambda_update_event_source_mapping':
      return executeOperation(
        awsLambdaUpdateEventSourceMappingContract,
        input,
        executeLambdaUpdateEventSourceMapping,
        'Failed to update Lambda event source mapping',
        signal
      )
    case 'lambda_update_function_code':
      return executeOperation(
        awsLambdaUpdateFunctionCodeContract,
        input,
        executeLambdaUpdateFunctionCode,
        'Failed to update Lambda function code',
        signal
      )
    case 'lambda_update_function_configuration':
      return executeOperation(
        awsLambdaUpdateFunctionConfigurationContract,
        input,
        executeLambdaUpdateFunctionConfiguration,
        'Failed to update Lambda function configuration',
        signal
      )
    case 'lambda_update_function_url_config':
      return executeOperation(
        awsLambdaUpdateFunctionUrlConfigContract,
        input,
        executeLambdaUpdateFunctionUrlConfig,
        'Failed to update Lambda function URL configuration',
        signal
      )
    default:
      return Response.json({ error: `Unsupported Lambda tool: ${toolId}` }, { status: 500 })
  }
}
