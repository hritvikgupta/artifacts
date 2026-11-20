// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/cloudwatch/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { toError } from '../../kit/errors.ts'
import type { AnyApiRouteContract, ContractBody } from '../../kit/contracts.ts'
import { awsCloudwatchDescribeAlarmHistoryContract } from '../../contracts/aws/cloudwatch-describe-alarm-history.ts'
import { awsCloudwatchDescribeAlarmsContract } from '../../contracts/aws/cloudwatch-describe-alarms.ts'
import { awsCloudwatchFilterLogEventsContract } from '../../contracts/aws/cloudwatch-filter-log-events.ts'
import { awsCloudwatchGetLogEventsContract } from '../../contracts/aws/cloudwatch-get-log-events.ts'
import { awsCloudwatchGetMetricStatisticsContract } from '../../contracts/aws/cloudwatch-get-metric-statistics.ts'
import { awsCloudwatchListMetricsContract } from '../../contracts/aws/cloudwatch-list-metrics.ts'
import { awsCloudwatchMuteAlarmContract } from '../../contracts/aws/cloudwatch-mute-alarm.ts'
import { awsCloudwatchPutLogGroupRetentionContract } from '../../contracts/aws/cloudwatch-put-log-group-retention.ts'
import { awsCloudwatchPutMetricDataContract } from '../../contracts/aws/cloudwatch-put-metric-data.ts'
import { awsCloudwatchQueryLogsContract } from '../../contracts/aws/cloudwatch-query-logs.ts'
import { awsCloudwatchUnmuteAlarmContract } from '../../contracts/aws/cloudwatch-unmute-alarm.ts'
import {
  cloudwatchLogGroupsContract,
  cloudwatchLogStreamsContract,
} from '../../contracts/cloudwatch.ts'
import {
  CloudWatchInputError,
  executeCloudwatchDescribeAlarmHistory,
  executeCloudwatchDescribeAlarms,
  executeCloudwatchDescribeLogGroups,
  executeCloudwatchDescribeLogStreams,
  executeCloudwatchFilterLogEvents,
  executeCloudwatchGetLogEvents,
  executeCloudwatchGetMetricStatistics,
  executeCloudwatchListMetrics,
  executeCloudwatchMuteAlarm,
  executeCloudwatchPutLogGroupRetention,
  executeCloudwatchPutMetricData,
  executeCloudwatchQueryLogs,
  executeCloudwatchUnmuteAlarm,
} from './operations.ts'
import { parseInternalToolInput } from '../../kit/parse-input.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

async function executeOperation<C extends AnyApiRouteContract>(
  contract: C,
  input: unknown,
  execute: (input: ContractBody<C>, signal?: AbortSignal) => Promise<unknown>,
  errorMessage: string,
  signal?: AbortSignal
): Promise<Response> {
  const parsed = parseInternalToolInput(contract, input)
  if (!parsed.success) return parsed.response
  try {
    const result = await execute(parsed.data, signal)
    signal?.throwIfAborted()
    return Response.json(result)
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof CloudWatchInputError) {
      return Response.json({ error: error.message }, { status: error.status })
    }
    return Response.json({ error: `${errorMessage}: ${toError(error).message}` }, { status: 500 })
  }
}

export const executeCloudwatchTool: InternalToolOperationHandler = async ({
  toolId,
  input,
  signal,
}) => {
  signal?.throwIfAborted()
  switch (toolId) {
    case 'cloudwatch_describe_alarm_history':
      return executeOperation(
        awsCloudwatchDescribeAlarmHistoryContract,
        input,
        executeCloudwatchDescribeAlarmHistory,
        'Failed to describe CloudWatch alarm history',
        signal
      )
    case 'cloudwatch_describe_alarms':
      return executeOperation(
        awsCloudwatchDescribeAlarmsContract,
        input,
        executeCloudwatchDescribeAlarms,
        'Failed to describe CloudWatch alarms',
        signal
      )
    case 'cloudwatch_describe_log_groups':
      return executeOperation(
        cloudwatchLogGroupsContract,
        input,
        executeCloudwatchDescribeLogGroups,
        'Failed to describe CloudWatch log groups',
        signal
      )
    case 'cloudwatch_describe_log_streams':
      return executeOperation(
        cloudwatchLogStreamsContract,
        input,
        executeCloudwatchDescribeLogStreams,
        'Failed to describe CloudWatch log streams',
        signal
      )
    case 'cloudwatch_filter_log_events':
      return executeOperation(
        awsCloudwatchFilterLogEventsContract,
        input,
        executeCloudwatchFilterLogEvents,
        'Failed to filter CloudWatch log events',
        signal
      )
    case 'cloudwatch_get_log_events':
      return executeOperation(
        awsCloudwatchGetLogEventsContract,
        input,
        executeCloudwatchGetLogEvents,
        'Failed to get CloudWatch log events',
        signal
      )
    case 'cloudwatch_get_metric_statistics':
      return executeOperation(
        awsCloudwatchGetMetricStatisticsContract,
        input,
        executeCloudwatchGetMetricStatistics,
        'Failed to get CloudWatch metric statistics',
        signal
      )
    case 'cloudwatch_list_metrics':
      return executeOperation(
        awsCloudwatchListMetricsContract,
        input,
        executeCloudwatchListMetrics,
        'Failed to list CloudWatch metrics',
        signal
      )
    case 'cloudwatch_mute_alarm':
      return executeOperation(
        awsCloudwatchMuteAlarmContract,
        input,
        executeCloudwatchMuteAlarm,
        'Failed to create CloudWatch alarm mute rule',
        signal
      )
    case 'cloudwatch_put_log_group_retention':
      return executeOperation(
        awsCloudwatchPutLogGroupRetentionContract,
        input,
        executeCloudwatchPutLogGroupRetention,
        'Failed to set CloudWatch log group retention',
        signal
      )
    case 'cloudwatch_put_metric_data':
      return executeOperation(
        awsCloudwatchPutMetricDataContract,
        input,
        executeCloudwatchPutMetricData,
        'Failed to publish CloudWatch metric',
        signal
      )
    case 'cloudwatch_query_logs':
      return executeOperation(
        awsCloudwatchQueryLogsContract,
        input,
        executeCloudwatchQueryLogs,
        'CloudWatch Log Insights query failed',
        signal
      )
    case 'cloudwatch_unmute_alarm':
      return executeOperation(
        awsCloudwatchUnmuteAlarmContract,
        input,
        executeCloudwatchUnmuteAlarm,
        'Failed to delete CloudWatch alarm mute rule',
        signal
      )
    default:
      return Response.json({ error: `Unsupported CloudWatch tool: ${toolId}` }, { status: 500 })
  }
}
