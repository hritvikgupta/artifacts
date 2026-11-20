// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/lambda/operations.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import {
  AddPermissionCommand,
  type ApplicationLogLevel,
  type Cors,
  CreateAliasCommand,
  CreateEventSourceMappingCommand,
  CreateFunctionCommand,
  CreateFunctionUrlConfigCommand,
  DeleteAliasCommand,
  DeleteEventSourceMappingCommand,
  DeleteFunctionCommand,
  DeleteFunctionConcurrencyCommand,
  DeleteFunctionEventInvokeConfigCommand,
  DeleteFunctionUrlConfigCommand,
  DeleteProvisionedConcurrencyConfigCommand,
  type DestinationConfig,
  type EventSourcePosition,
  type FullDocument,
  type FunctionUrlAuthType,
  GetAccountSettingsCommand,
  GetAliasCommand,
  GetEventSourceMappingCommand,
  GetFunctionCommand,
  GetFunctionConcurrencyCommand,
  GetFunctionConfigurationCommand,
  GetFunctionEventInvokeConfigCommand,
  GetFunctionRecursionConfigCommand,
  GetFunctionUrlConfigCommand,
  GetLayerVersionCommand,
  GetPolicyCommand,
  GetProvisionedConcurrencyConfigCommand,
  GetRuntimeManagementConfigCommand,
  type InvocationType,
  InvokeCommand,
  type InvokeMode,
  ListAliasesCommand,
  ListEventSourceMappingsCommand,
  ListFunctionEventInvokeConfigsCommand,
  ListFunctionsCommand,
  ListFunctionUrlConfigsCommand,
  ListLayersCommand,
  ListLayerVersionsCommand,
  ListProvisionedConcurrencyConfigsCommand,
  ListTagsCommand,
  ListVersionsByFunctionCommand,
  type LogFormat,
  type LoggingConfig,
  type LogType,
  PublishVersionCommand,
  PutFunctionConcurrencyCommand,
  PutFunctionEventInvokeConfigCommand,
  PutFunctionRecursionConfigCommand,
  PutProvisionedConcurrencyConfigCommand,
  PutRuntimeManagementConfigCommand,
  type RecursiveLoop,
  RemovePermissionCommand,
  type Runtime,
  type SnapStartApplyOn,
  type SourceAccessConfiguration,
  type SourceAccessType,
  type SystemLogLevel,
  TagResourceCommand,
  type TracingMode,
  UntagResourceCommand,
  UpdateAliasCommand,
  UpdateEventSourceMappingCommand,
  UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand,
  UpdateFunctionUrlConfigCommand,
  type UpdateRuntimeOn,
} from '@aws-sdk/client-lambda'
import type { AwsLambdaAddPermissionBody } from '../../contracts/aws/lambda-add-permission.ts'
import type { AwsLambdaCreateAliasBody } from '../../contracts/aws/lambda-create-alias.ts'
import type { AwsLambdaCreateEventSourceMappingBody } from '../../contracts/aws/lambda-create-event-source-mapping.ts'
import type { AwsLambdaCreateFunctionBody } from '../../contracts/aws/lambda-create-function.ts'
import type { AwsLambdaCreateFunctionUrlConfigBody } from '../../contracts/aws/lambda-create-function-url-config.ts'
import type { AwsLambdaDeleteAliasBody } from '../../contracts/aws/lambda-delete-alias.ts'
import type { AwsLambdaDeleteEventSourceMappingBody } from '../../contracts/aws/lambda-delete-event-source-mapping.ts'
import type { AwsLambdaDeleteFunctionBody } from '../../contracts/aws/lambda-delete-function.ts'
import type { AwsLambdaDeleteFunctionConcurrencyBody } from '../../contracts/aws/lambda-delete-function-concurrency.ts'
import type { AwsLambdaDeleteFunctionEventInvokeConfigBody } from '../../contracts/aws/lambda-delete-function-event-invoke-config.ts'
import type { AwsLambdaDeleteFunctionUrlConfigBody } from '../../contracts/aws/lambda-delete-function-url-config.ts'
import type { AwsLambdaDeleteProvisionedConcurrencyConfigBody } from '../../contracts/aws/lambda-delete-provisioned-concurrency-config.ts'
import type { AwsLambdaGetAccountSettingsBody } from '../../contracts/aws/lambda-get-account-settings.ts'
import type { AwsLambdaGetAliasBody } from '../../contracts/aws/lambda-get-alias.ts'
import type { AwsLambdaGetEventSourceMappingBody } from '../../contracts/aws/lambda-get-event-source-mapping.ts'
import type { AwsLambdaGetFunctionBody } from '../../contracts/aws/lambda-get-function.ts'
import type { AwsLambdaGetFunctionConcurrencyBody } from '../../contracts/aws/lambda-get-function-concurrency.ts'
import type { AwsLambdaGetFunctionConfigurationBody } from '../../contracts/aws/lambda-get-function-configuration.ts'
import type { AwsLambdaGetFunctionEventInvokeConfigBody } from '../../contracts/aws/lambda-get-function-event-invoke-config.ts'
import type { AwsLambdaGetFunctionRecursionConfigBody } from '../../contracts/aws/lambda-get-function-recursion-config.ts'
import type { AwsLambdaGetFunctionUrlConfigBody } from '../../contracts/aws/lambda-get-function-url-config.ts'
import type { AwsLambdaGetLayerVersionBody } from '../../contracts/aws/lambda-get-layer-version.ts'
import type { AwsLambdaGetPolicyBody } from '../../contracts/aws/lambda-get-policy.ts'
import type { AwsLambdaGetProvisionedConcurrencyConfigBody } from '../../contracts/aws/lambda-get-provisioned-concurrency-config.ts'
import type { AwsLambdaGetRuntimeManagementConfigBody } from '../../contracts/aws/lambda-get-runtime-management-config.ts'
import type { AwsLambdaInvokeBody } from '../../contracts/aws/lambda-invoke.ts'
import type { AwsLambdaListAliasesBody } from '../../contracts/aws/lambda-list-aliases.ts'
import type { AwsLambdaListEventSourceMappingsBody } from '../../contracts/aws/lambda-list-event-source-mappings.ts'
import type { AwsLambdaListFunctionEventInvokeConfigsBody } from '../../contracts/aws/lambda-list-function-event-invoke-configs.ts'
import type { AwsLambdaListFunctionUrlConfigsBody } from '../../contracts/aws/lambda-list-function-url-configs.ts'
import type { AwsLambdaListFunctionsBody } from '../../contracts/aws/lambda-list-functions.ts'
import type { AwsLambdaListLayerVersionsBody } from '../../contracts/aws/lambda-list-layer-versions.ts'
import type { AwsLambdaListLayersBody } from '../../contracts/aws/lambda-list-layers.ts'
import type { AwsLambdaListProvisionedConcurrencyConfigsBody } from '../../contracts/aws/lambda-list-provisioned-concurrency-configs.ts'
import type { AwsLambdaListTagsBody } from '../../contracts/aws/lambda-list-tags.ts'
import type { AwsLambdaListVersionsByFunctionBody } from '../../contracts/aws/lambda-list-versions-by-function.ts'
import type { AwsLambdaPublishVersionBody } from '../../contracts/aws/lambda-publish-version.ts'
import type { AwsLambdaPutFunctionConcurrencyBody } from '../../contracts/aws/lambda-put-function-concurrency.ts'
import type { AwsLambdaPutFunctionEventInvokeConfigBody } from '../../contracts/aws/lambda-put-function-event-invoke-config.ts'
import type { AwsLambdaPutFunctionRecursionConfigBody } from '../../contracts/aws/lambda-put-function-recursion-config.ts'
import type { AwsLambdaPutProvisionedConcurrencyConfigBody } from '../../contracts/aws/lambda-put-provisioned-concurrency-config.ts'
import type { AwsLambdaPutRuntimeManagementConfigBody } from '../../contracts/aws/lambda-put-runtime-management-config.ts'
import type { AwsLambdaRemovePermissionBody } from '../../contracts/aws/lambda-remove-permission.ts'
import type { AwsLambdaTagResourceBody } from '../../contracts/aws/lambda-tag-resource.ts'
import type { AwsLambdaUntagResourceBody } from '../../contracts/aws/lambda-untag-resource.ts'
import type { AwsLambdaUpdateAliasBody } from '../../contracts/aws/lambda-update-alias.ts'
import type { AwsLambdaUpdateEventSourceMappingBody } from '../../contracts/aws/lambda-update-event-source-mapping.ts'
import type { AwsLambdaUpdateFunctionCodeBody } from '../../contracts/aws/lambda-update-function-code.ts'
import type { AwsLambdaUpdateFunctionConfigurationBody } from '../../contracts/aws/lambda-update-function-configuration.ts'
import type { AwsLambdaUpdateFunctionUrlConfigBody } from '../../contracts/aws/lambda-update-function-url-config.ts'
import {
  createLambdaClient,
  decodeInvocationPayload,
  decodeLogResult,
  encodeInvocationPayload,
  mapAliasConfiguration,
  mapEventInvokeConfig,
  mapEventSourceMapping,
  mapFunctionConfiguration,
  mapFunctionUrlConfig,
  mapLayer,
  mapLayerVersion,
  mapProvisionedConcurrency,
} from './client.ts'

/**
 * Builds the SDK `DestinationConfig` wrapper from the two flat destination ARNs the
 * block exposes, returning `undefined` when neither was supplied so the field is omitted.
 */
function toDestinationConfig(
  onSuccess?: string,
  onFailure?: string
): DestinationConfig | undefined {
  if (!onSuccess && !onFailure) return undefined
  return {
    ...(onSuccess ? { OnSuccess: { Destination: onSuccess } } : {}),
    ...(onFailure ? { OnFailure: { Destination: onFailure } } : {}),
  }
}

/** Builds the SDK `Cors` wrapper from the flat `cors*` fields the block exposes. */
function toCors(input: {
  corsAllowCredentials?: boolean
  corsAllowOrigins?: string[]
  corsAllowMethods?: string[]
  corsAllowHeaders?: string[]
  corsExposeHeaders?: string[]
  corsMaxAge?: number
}): Cors | undefined {
  const cors: Cors = {
    ...(input.corsAllowCredentials !== undefined
      ? { AllowCredentials: input.corsAllowCredentials }
      : {}),
    ...(input.corsAllowOrigins ? { AllowOrigins: input.corsAllowOrigins } : {}),
    ...(input.corsAllowMethods ? { AllowMethods: input.corsAllowMethods } : {}),
    ...(input.corsAllowHeaders ? { AllowHeaders: input.corsAllowHeaders } : {}),
    ...(input.corsExposeHeaders ? { ExposeHeaders: input.corsExposeHeaders } : {}),
    ...(input.corsMaxAge !== undefined ? { MaxAge: input.corsMaxAge } : {}),
  }
  return Object.keys(cors).length > 0 ? cors : undefined
}

/**
 * Builds the SDK `VpcConfig` wrapper, omitted entirely when neither list was supplied.
 * A Lambda VPC attachment is a unit, so both lists are always sent together — emitting only
 * one of them would leave a half-configured attachment. The contract already rejects a
 * one-sided request; the defaults here keep that guarantee if it is ever called directly.
 */
function toVpcConfig(subnetIds?: string[], securityGroupIds?: string[]) {
  if (!subnetIds && !securityGroupIds) return undefined
  return {
    SubnetIds: subnetIds ?? [],
    SecurityGroupIds: securityGroupIds ?? [],
  }
}

/** Builds the SDK `LoggingConfig` wrapper, omitted entirely when no field was supplied. */
function toLoggingConfig(
  logFormat?: string,
  logGroup?: string,
  applicationLogLevel?: ApplicationLogLevel,
  systemLogLevel?: SystemLogLevel
): LoggingConfig | undefined {
  if (!logFormat && !logGroup && !applicationLogLevel && !systemLogLevel) return undefined
  return {
    ...(logFormat ? { LogFormat: logFormat as LogFormat } : {}),
    ...(logGroup ? { LogGroup: logGroup } : {}),
    ...(applicationLogLevel ? { ApplicationLogLevel: applicationLogLevel } : {}),
    ...(systemLogLevel ? { SystemLogLevel: systemLogLevel } : {}),
  }
}

/** Builds the SDK `DocumentDBEventSourceConfig` wrapper from the flat DocumentDB fields. */
function toDocumentDbConfig(input: {
  documentDbDatabaseName?: string
  documentDbCollectionName?: string
  documentDbFullDocument?: string
}) {
  if (
    !input.documentDbDatabaseName &&
    !input.documentDbCollectionName &&
    !input.documentDbFullDocument
  ) {
    return undefined
  }
  return {
    ...(input.documentDbDatabaseName ? { DatabaseName: input.documentDbDatabaseName } : {}),
    ...(input.documentDbCollectionName ? { CollectionName: input.documentDbCollectionName } : {}),
    ...(input.documentDbFullDocument
      ? { FullDocument: input.documentDbFullDocument as FullDocument }
      : {}),
  }
}

/** Maps the camelCase source access configuration entries onto the SDK shape. */
function toSourceAccessConfigurations(
  configs?: Array<{ type: SourceAccessType; uri: string }>
): SourceAccessConfiguration[] | undefined {
  if (!configs) return undefined
  return configs.map((config) => ({
    Type: config.type,
    URI: config.uri,
  }))
}

/** Wraps a consumer group ID into the SDK's Kafka event source config, when one was given. */
function toKafkaConfig(consumerGroupId?: string) {
  return consumerGroupId ? { ConsumerGroupId: consumerGroupId } : undefined
}

/** Builds the SDK `FilterCriteria` wrapper from the flat list of filter pattern strings. */
function toFilterCriteria(patterns?: string[]) {
  if (!patterns) return undefined
  return { Filters: patterns.map((pattern) => ({ Pattern: pattern })) }
}

export async function executeLambdaInvoke(input: AwsLambdaInvokeBody, signal?: AbortSignal) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new InvokeCommand({
        FunctionName: input.functionName,
        InvocationType: input.invocationType as InvocationType | undefined,
        LogType: input.logType as LogType | undefined,
        ClientContext: input.clientContext,
        Qualifier: input.qualifier,
        TenantId: input.tenantId,
        Payload: encodeInvocationPayload(input.payload),
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        statusCode: response.StatusCode ?? null,
        payload: decodeInvocationPayload(response.Payload),
        functionError: response.FunctionError ?? null,
        logResult: decodeLogResult(response.LogResult),
        executedVersion: response.ExecutedVersion ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListFunctions(
  input: AwsLambdaListFunctionsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListFunctionsCommand({
        FunctionVersion: input.functionVersion,
        MasterRegion: input.masterRegion,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        functions: (response.Functions ?? []).map(mapFunctionConfiguration),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunction(
  input: AwsLambdaGetFunctionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionCommand({ FunctionName: input.functionName, Qualifier: input.qualifier }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        configuration: response.Configuration
          ? mapFunctionConfiguration(response.Configuration)
          : null,
        code: response.Code
          ? {
              repositoryType: response.Code.RepositoryType ?? null,
              location: response.Code.Location ?? null,
              imageUri: response.Code.ImageUri ?? null,
              resolvedImageUri: response.Code.ResolvedImageUri ?? null,
              sourceKmsKeyArn: response.Code.SourceKMSKeyArn ?? null,
              error: response.Code.Error
                ? {
                    errorCode: response.Code.Error.ErrorCode ?? null,
                    message: response.Code.Error.Message ?? null,
                  }
                : null,
            }
          : null,
        tags: response.Tags ?? {},
        tagsError: response.TagsError
          ? {
              errorCode: response.TagsError.ErrorCode ?? null,
              message: response.TagsError.Message ?? null,
            }
          : null,
        reservedConcurrentExecutions: response.Concurrency?.ReservedConcurrentExecutions ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunctionConfiguration(
  input: AwsLambdaGetFunctionConfigurationBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionConfigurationCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { configuration: mapFunctionConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaCreateFunction(
  input: AwsLambdaCreateFunctionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new CreateFunctionCommand({
        FunctionName: input.functionName,
        Role: input.role,
        Runtime: input.runtime as Runtime | undefined,
        Handler: input.handler,
        PackageType: input.packageType ?? (input.imageUri ? 'Image' : undefined),
        Code: {
          S3Bucket: input.s3Bucket,
          S3Key: input.s3Key,
          S3ObjectVersion: input.s3ObjectVersion,
          ImageUri: input.imageUri,
          SourceKMSKeyArn: input.sourceKmsKeyArn,
        },
        Description: input.description,
        Timeout: input.functionTimeout,
        MemorySize: input.memorySize,
        Publish: input.publish,
        Environment: input.environment ? { Variables: input.environment } : undefined,
        Tags: input.tags,
        Architectures: input.architectures,
        Layers: input.layers,
        VpcConfig: toVpcConfig(input.vpcSubnetIds, input.vpcSecurityGroupIds),
        TracingConfig: input.tracingMode ? { Mode: input.tracingMode as TracingMode } : undefined,
        DeadLetterConfig: input.deadLetterTargetArn
          ? { TargetArn: input.deadLetterTargetArn }
          : undefined,
        KMSKeyArn: input.kmsKeyArn,
        EphemeralStorage:
          input.ephemeralStorageSize !== undefined
            ? { Size: input.ephemeralStorageSize }
            : undefined,
        SnapStart: input.snapStartApplyOn
          ? { ApplyOn: input.snapStartApplyOn as SnapStartApplyOn }
          : undefined,
        LoggingConfig: toLoggingConfig(input.logFormat, input.logGroup),
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { configuration: mapFunctionConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUpdateFunctionCode(
  input: AwsLambdaUpdateFunctionCodeBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new UpdateFunctionCodeCommand({
        FunctionName: input.functionName,
        S3Bucket: input.s3Bucket,
        S3Key: input.s3Key,
        S3ObjectVersion: input.s3ObjectVersion,
        ImageUri: input.imageUri,
        SourceKMSKeyArn: input.sourceKmsKeyArn,
        Architectures: input.architectures,
        Publish: input.publish,
        DryRun: input.dryRun,
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { configuration: mapFunctionConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUpdateFunctionConfiguration(
  input: AwsLambdaUpdateFunctionConfigurationBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new UpdateFunctionConfigurationCommand({
        FunctionName: input.functionName,
        Role: input.role,
        Runtime: input.runtime as Runtime | undefined,
        Handler: input.handler,
        Description: input.description,
        Timeout: input.functionTimeout,
        MemorySize: input.memorySize,
        Environment: input.environment ? { Variables: input.environment } : undefined,
        Layers: input.layers,
        VpcConfig: toVpcConfig(input.vpcSubnetIds, input.vpcSecurityGroupIds),
        TracingConfig: input.tracingMode ? { Mode: input.tracingMode as TracingMode } : undefined,
        DeadLetterConfig: input.deadLetterTargetArn
          ? { TargetArn: input.deadLetterTargetArn }
          : undefined,
        KMSKeyArn: input.kmsKeyArn,
        EphemeralStorage:
          input.ephemeralStorageSize !== undefined
            ? { Size: input.ephemeralStorageSize }
            : undefined,
        SnapStart: input.snapStartApplyOn
          ? { ApplyOn: input.snapStartApplyOn as SnapStartApplyOn }
          : undefined,
        LoggingConfig: toLoggingConfig(
          input.logFormat,
          input.logGroup,
          input.applicationLogLevel,
          input.systemLogLevel
        ),
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { configuration: mapFunctionConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteFunction(
  input: AwsLambdaDeleteFunctionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new DeleteFunctionCommand({ FunctionName: input.functionName, Qualifier: input.qualifier }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        message: input.qualifier
          ? `Version "${input.qualifier}" of function "${input.functionName}" was deleted`
          : `Function "${input.functionName}" was deleted`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPublishVersion(
  input: AwsLambdaPublishVersionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PublishVersionCommand({
        FunctionName: input.functionName,
        CodeSha256: input.codeSha256,
        Description: input.description,
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { configuration: mapFunctionConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListVersionsByFunction(
  input: AwsLambdaListVersionsByFunctionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListVersionsByFunctionCommand({
        FunctionName: input.functionName,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        versions: (response.Versions ?? []).map(mapFunctionConfiguration),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaCreateAlias(
  input: AwsLambdaCreateAliasBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new CreateAliasCommand({
        FunctionName: input.functionName,
        Name: input.aliasName,
        FunctionVersion: input.aliasFunctionVersion,
        Description: input.description,
        RoutingConfig: input.additionalVersionWeights
          ? { AdditionalVersionWeights: input.additionalVersionWeights }
          : undefined,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { alias: mapAliasConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetAlias(input: AwsLambdaGetAliasBody, signal?: AbortSignal) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetAliasCommand({ FunctionName: input.functionName, Name: input.aliasName }),
      { abortSignal: signal }
    )
    return { success: true, output: { alias: mapAliasConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUpdateAlias(
  input: AwsLambdaUpdateAliasBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new UpdateAliasCommand({
        FunctionName: input.functionName,
        Name: input.aliasName,
        FunctionVersion: input.aliasFunctionVersion,
        Description: input.description,
        RoutingConfig: input.additionalVersionWeights
          ? { AdditionalVersionWeights: input.additionalVersionWeights }
          : undefined,
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { alias: mapAliasConfiguration(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteAlias(
  input: AwsLambdaDeleteAliasBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new DeleteAliasCommand({ FunctionName: input.functionName, Name: input.aliasName }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        message: `Alias "${input.aliasName}" was deleted from function "${input.functionName}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListAliases(
  input: AwsLambdaListAliasesBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListAliasesCommand({
        FunctionName: input.functionName,
        FunctionVersion: input.aliasFunctionVersion,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        aliases: (response.Aliases ?? []).map(mapAliasConfiguration),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaAddPermission(
  input: AwsLambdaAddPermissionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new AddPermissionCommand({
        FunctionName: input.functionName,
        StatementId: input.statementId,
        Action: input.action,
        Principal: input.principal,
        SourceArn: input.sourceArn,
        SourceAccount: input.sourceAccount,
        PrincipalOrgID: input.principalOrgId,
        EventSourceToken: input.eventSourceToken,
        FunctionUrlAuthType: input.functionUrlAuthType as FunctionUrlAuthType | undefined,
        Qualifier: input.qualifier,
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { statement: response.Statement ?? null } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaRemovePermission(
  input: AwsLambdaRemovePermissionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new RemovePermissionCommand({
        FunctionName: input.functionName,
        StatementId: input.statementId,
        Qualifier: input.qualifier,
        RevisionId: input.revisionId,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        message: `Permission statement "${input.statementId}" was removed from function "${input.functionName}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetPolicy(input: AwsLambdaGetPolicyBody, signal?: AbortSignal) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetPolicyCommand({ FunctionName: input.functionName, Qualifier: input.qualifier }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        policy: response.Policy ?? null,
        revisionId: response.RevisionId ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaCreateEventSourceMapping(
  input: AwsLambdaCreateEventSourceMappingBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new CreateEventSourceMappingCommand({
        FunctionName: input.functionName,
        EventSourceArn: input.eventSourceArn,
        Enabled: input.enabled,
        BatchSize: input.batchSize,
        MaximumBatchingWindowInSeconds: input.maximumBatchingWindowInSeconds,
        StartingPosition: input.startingPosition as EventSourcePosition | undefined,
        StartingPositionTimestamp: input.startingPositionTimestamp
          ? new Date(input.startingPositionTimestamp)
          : undefined,
        ParallelizationFactor: input.parallelizationFactor,
        MaximumRecordAgeInSeconds: input.maximumRecordAgeInSeconds,
        MaximumRetryAttempts: input.maximumRetryAttempts,
        BisectBatchOnFunctionError: input.bisectBatchOnFunctionError,
        TumblingWindowInSeconds: input.tumblingWindowInSeconds,
        ScalingConfig:
          input.maximumConcurrency !== undefined
            ? { MaximumConcurrency: input.maximumConcurrency }
            : undefined,
        Topics: input.topics,
        Queues: input.queues,
        FunctionResponseTypes: input.functionResponseTypes,
        FilterCriteria: toFilterCriteria(input.filterPatterns),
        DestinationConfig: toDestinationConfig(
          input.onSuccessDestination,
          input.onFailureDestination
        ),
        KMSKeyArn: input.kmsKeyArn,
        Tags: input.tags,
        SourceAccessConfigurations: toSourceAccessConfigurations(input.sourceAccessConfigurations),
        DocumentDBEventSourceConfig: toDocumentDbConfig(input),
        AmazonManagedKafkaEventSourceConfig: toKafkaConfig(input.amazonManagedKafkaConsumerGroupId),
        SelfManagedKafkaEventSourceConfig: toKafkaConfig(input.selfManagedKafkaConsumerGroupId),
        SelfManagedEventSource: input.selfManagedKafkaBootstrapServers?.length
          ? { Endpoints: { KAFKA_BOOTSTRAP_SERVERS: input.selfManagedKafkaBootstrapServers } }
          : undefined,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { eventSourceMapping: mapEventSourceMapping(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetEventSourceMapping(
  input: AwsLambdaGetEventSourceMappingBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(new GetEventSourceMappingCommand({ UUID: input.uuid }), {
      abortSignal: signal,
    })
    return { success: true, output: { eventSourceMapping: mapEventSourceMapping(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUpdateEventSourceMapping(
  input: AwsLambdaUpdateEventSourceMappingBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new UpdateEventSourceMappingCommand({
        UUID: input.uuid,
        FunctionName: input.functionName,
        Enabled: input.enabled,
        BatchSize: input.batchSize,
        MaximumBatchingWindowInSeconds: input.maximumBatchingWindowInSeconds,
        ParallelizationFactor: input.parallelizationFactor,
        MaximumRecordAgeInSeconds: input.maximumRecordAgeInSeconds,
        MaximumRetryAttempts: input.maximumRetryAttempts,
        BisectBatchOnFunctionError: input.bisectBatchOnFunctionError,
        TumblingWindowInSeconds: input.tumblingWindowInSeconds,
        ScalingConfig:
          input.maximumConcurrency !== undefined
            ? { MaximumConcurrency: input.maximumConcurrency }
            : undefined,
        FunctionResponseTypes: input.functionResponseTypes,
        FilterCriteria: toFilterCriteria(input.filterPatterns),
        DestinationConfig: toDestinationConfig(
          input.onSuccessDestination,
          input.onFailureDestination
        ),
        KMSKeyArn: input.kmsKeyArn,
        SourceAccessConfigurations: toSourceAccessConfigurations(input.sourceAccessConfigurations),
        DocumentDBEventSourceConfig: toDocumentDbConfig(input),
        AmazonManagedKafkaEventSourceConfig: toKafkaConfig(input.amazonManagedKafkaConsumerGroupId),
        SelfManagedKafkaEventSourceConfig: toKafkaConfig(input.selfManagedKafkaConsumerGroupId),
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { eventSourceMapping: mapEventSourceMapping(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteEventSourceMapping(
  input: AwsLambdaDeleteEventSourceMappingBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(new DeleteEventSourceMappingCommand({ UUID: input.uuid }), {
      abortSignal: signal,
    })
    return { success: true, output: { eventSourceMapping: mapEventSourceMapping(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListEventSourceMappings(
  input: AwsLambdaListEventSourceMappingsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListEventSourceMappingsCommand({
        FunctionName: input.functionName,
        EventSourceArn: input.eventSourceArn,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        eventSourceMappings: (response.EventSourceMappings ?? []).map(mapEventSourceMapping),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunctionConcurrency(
  input: AwsLambdaGetFunctionConcurrencyBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionConcurrencyCommand({ FunctionName: input.functionName }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: { reservedConcurrentExecutions: response.ReservedConcurrentExecutions ?? null },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPutFunctionConcurrency(
  input: AwsLambdaPutFunctionConcurrencyBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PutFunctionConcurrencyCommand({
        FunctionName: input.functionName,
        ReservedConcurrentExecutions: input.reservedConcurrentExecutions,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: { reservedConcurrentExecutions: response.ReservedConcurrentExecutions ?? null },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteFunctionConcurrency(
  input: AwsLambdaDeleteFunctionConcurrencyBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(new DeleteFunctionConcurrencyCommand({ FunctionName: input.functionName }), {
      abortSignal: signal,
    })
    return {
      success: true,
      output: {
        message: `Reserved concurrency was removed from function "${input.functionName}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetProvisionedConcurrencyConfig(
  input: AwsLambdaGetProvisionedConcurrencyConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetProvisionedConcurrencyConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: { provisionedConcurrency: mapProvisionedConcurrency(response) },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPutProvisionedConcurrencyConfig(
  input: AwsLambdaPutProvisionedConcurrencyConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PutProvisionedConcurrencyConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
        ProvisionedConcurrentExecutions: input.provisionedConcurrentExecutions,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: { provisionedConcurrency: mapProvisionedConcurrency(response) },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteProvisionedConcurrencyConfig(
  input: AwsLambdaDeleteProvisionedConcurrencyConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new DeleteProvisionedConcurrencyConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        message: `Provisioned concurrency was removed from "${input.functionName}:${input.qualifier}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListProvisionedConcurrencyConfigs(
  input: AwsLambdaListProvisionedConcurrencyConfigsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListProvisionedConcurrencyConfigsCommand({
        FunctionName: input.functionName,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        provisionedConcurrencyConfigs: (response.ProvisionedConcurrencyConfigs ?? []).map(
          mapProvisionedConcurrency
        ),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaCreateFunctionUrlConfig(
  input: AwsLambdaCreateFunctionUrlConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new CreateFunctionUrlConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
        AuthType: input.authType as FunctionUrlAuthType,
        InvokeMode: input.invokeMode as InvokeMode | undefined,
        Cors: toCors(input),
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { functionUrlConfig: mapFunctionUrlConfig(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunctionUrlConfig(
  input: AwsLambdaGetFunctionUrlConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionUrlConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { functionUrlConfig: mapFunctionUrlConfig(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUpdateFunctionUrlConfig(
  input: AwsLambdaUpdateFunctionUrlConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new UpdateFunctionUrlConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
        AuthType: input.authType as FunctionUrlAuthType | undefined,
        InvokeMode: input.invokeMode as InvokeMode | undefined,
        Cors: toCors(input),
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { functionUrlConfig: mapFunctionUrlConfig(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteFunctionUrlConfig(
  input: AwsLambdaDeleteFunctionUrlConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new DeleteFunctionUrlConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: { message: `Function URL was deleted from function "${input.functionName}"` },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListFunctionUrlConfigs(
  input: AwsLambdaListFunctionUrlConfigsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListFunctionUrlConfigsCommand({
        FunctionName: input.functionName,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        functionUrlConfigs: (response.FunctionUrlConfigs ?? []).map(mapFunctionUrlConfig),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunctionEventInvokeConfig(
  input: AwsLambdaGetFunctionEventInvokeConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionEventInvokeConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { eventInvokeConfig: mapEventInvokeConfig(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPutFunctionEventInvokeConfig(
  input: AwsLambdaPutFunctionEventInvokeConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PutFunctionEventInvokeConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
        MaximumRetryAttempts: input.maximumRetryAttempts,
        MaximumEventAgeInSeconds: input.maximumEventAgeInSeconds,
        DestinationConfig: toDestinationConfig(
          input.onSuccessDestination,
          input.onFailureDestination
        ),
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { eventInvokeConfig: mapEventInvokeConfig(response) } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaDeleteFunctionEventInvokeConfig(
  input: AwsLambdaDeleteFunctionEventInvokeConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new DeleteFunctionEventInvokeConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        message: `Asynchronous invocation configuration was removed from function "${input.functionName}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListFunctionEventInvokeConfigs(
  input: AwsLambdaListFunctionEventInvokeConfigsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListFunctionEventInvokeConfigsCommand({
        FunctionName: input.functionName,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        eventInvokeConfigs: (response.FunctionEventInvokeConfigs ?? []).map(mapEventInvokeConfig),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListLayers(
  input: AwsLambdaListLayersBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListLayersCommand({
        CompatibleRuntime: input.compatibleRuntime as Runtime | undefined,
        CompatibleArchitecture: input.compatibleArchitecture,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        layers: (response.Layers ?? []).map(mapLayer),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListLayerVersions(
  input: AwsLambdaListLayerVersionsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new ListLayerVersionsCommand({
        LayerName: input.layerName,
        CompatibleRuntime: input.compatibleRuntime as Runtime | undefined,
        CompatibleArchitecture: input.compatibleArchitecture,
        Marker: input.marker,
        MaxItems: input.maxItems,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        layerVersions: (response.LayerVersions ?? []).map(mapLayerVersion),
        nextMarker: response.NextMarker ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetLayerVersion(
  input: AwsLambdaGetLayerVersionBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetLayerVersionCommand({
        LayerName: input.layerName,
        VersionNumber: input.versionNumber,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        layerVersion: {
          ...mapLayerVersion(response),
          layerArn: response.LayerArn ?? null,
          contentLocation: response.Content?.Location ?? null,
          contentCodeSha256: response.Content?.CodeSha256 ?? null,
          contentCodeSize: response.Content?.CodeSize ?? null,
          contentSigningProfileVersionArn: response.Content?.SigningProfileVersionArn ?? null,
          contentSigningJobArn: response.Content?.SigningJobArn ?? null,
        },
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaListTags(input: AwsLambdaListTagsBody, signal?: AbortSignal) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(new ListTagsCommand({ Resource: input.resourceArn }), {
      abortSignal: signal,
    })
    return { success: true, output: { tags: response.Tags ?? {} } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaTagResource(
  input: AwsLambdaTagResourceBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(new TagResourceCommand({ Resource: input.resourceArn, Tags: input.tags }), {
      abortSignal: signal,
    })
    const count = Object.keys(input.tags).length
    return {
      success: true,
      output: {
        message: `${count} tag${count === 1 ? '' : 's'} applied to "${input.resourceArn}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaUntagResource(
  input: AwsLambdaUntagResourceBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    await client.send(
      new UntagResourceCommand({ Resource: input.resourceArn, TagKeys: input.tagKeys }),
      { abortSignal: signal }
    )
    const count = input.tagKeys.length
    return {
      success: true,
      output: {
        message: `${count} tag${count === 1 ? '' : 's'} removed from "${input.resourceArn}"`,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetAccountSettings(
  input: AwsLambdaGetAccountSettingsBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(new GetAccountSettingsCommand({}), { abortSignal: signal })
    return {
      success: true,
      output: {
        accountLimit: response.AccountLimit
          ? {
              totalCodeSize: response.AccountLimit.TotalCodeSize ?? null,
              codeSizeUnzipped: response.AccountLimit.CodeSizeUnzipped ?? null,
              codeSizeZipped: response.AccountLimit.CodeSizeZipped ?? null,
              concurrentExecutions: response.AccountLimit.ConcurrentExecutions ?? null,
              unreservedConcurrentExecutions:
                response.AccountLimit.UnreservedConcurrentExecutions ?? null,
            }
          : null,
        accountUsage: response.AccountUsage
          ? {
              totalCodeSize: response.AccountUsage.TotalCodeSize ?? null,
              functionCount: response.AccountUsage.FunctionCount ?? null,
            }
          : null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetFunctionRecursionConfig(
  input: AwsLambdaGetFunctionRecursionConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetFunctionRecursionConfigCommand({ FunctionName: input.functionName }),
      { abortSignal: signal }
    )
    return { success: true, output: { recursiveLoop: response.RecursiveLoop ?? null } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPutFunctionRecursionConfig(
  input: AwsLambdaPutFunctionRecursionConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PutFunctionRecursionConfigCommand({
        FunctionName: input.functionName,
        RecursiveLoop: input.recursiveLoop as RecursiveLoop,
      }),
      { abortSignal: signal }
    )
    return { success: true, output: { recursiveLoop: response.RecursiveLoop ?? null } }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaGetRuntimeManagementConfig(
  input: AwsLambdaGetRuntimeManagementConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new GetRuntimeManagementConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        updateRuntimeOn: response.UpdateRuntimeOn ?? null,
        runtimeVersionArn: response.RuntimeVersionArn ?? null,
        functionArn: response.FunctionArn ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}

export async function executeLambdaPutRuntimeManagementConfig(
  input: AwsLambdaPutRuntimeManagementConfigBody,
  signal?: AbortSignal
) {
  const client = createLambdaClient(input)
  try {
    const response = await client.send(
      new PutRuntimeManagementConfigCommand({
        FunctionName: input.functionName,
        Qualifier: input.qualifier,
        UpdateRuntimeOn: input.updateRuntimeOn as UpdateRuntimeOn,
        RuntimeVersionArn: input.runtimeVersionArn,
      }),
      { abortSignal: signal }
    )
    return {
      success: true,
      output: {
        updateRuntimeOn: response.UpdateRuntimeOn ?? null,
        runtimeVersionArn: response.RuntimeVersionArn ?? null,
        functionArn: response.FunctionArn ?? null,
      },
    }
  } finally {
    client.destroy()
  }
}
