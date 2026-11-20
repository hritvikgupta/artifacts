// From Sim (github.com/simstudioai/sim, apps/sim/tools/cloudwatch/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { describeAlarmHistoryTool } from './describe_alarm_history.ts'
import { describeAlarmsTool } from './describe_alarms.ts'
import { describeLogGroupsTool } from './describe_log_groups.ts'
import { describeLogStreamsTool } from './describe_log_streams.ts'
import { filterLogEventsTool } from './filter_log_events.ts'
import { getLogEventsTool } from './get_log_events.ts'
import { getMetricStatisticsTool } from './get_metric_statistics.ts'
import { listMetricsTool } from './list_metrics.ts'
import { muteAlarmTool } from './mute_alarm.ts'
import { putLogGroupRetentionTool } from './put_log_group_retention.ts'
import { putMetricDataTool } from './put_metric_data.ts'
import { queryLogsTool } from './query_logs.ts'
import { unmuteAlarmTool } from './unmute_alarm.ts'

export * from './types.ts'

export const cloudwatchDescribeAlarmHistoryTool = describeAlarmHistoryTool
export const cloudwatchDescribeAlarmsTool = describeAlarmsTool
export const cloudwatchDescribeLogGroupsTool = describeLogGroupsTool
export const cloudwatchDescribeLogStreamsTool = describeLogStreamsTool
export const cloudwatchFilterLogEventsTool = filterLogEventsTool
export const cloudwatchGetLogEventsTool = getLogEventsTool
export const cloudwatchGetMetricStatisticsTool = getMetricStatisticsTool
export const cloudwatchListMetricsTool = listMetricsTool
export const cloudwatchMuteAlarmTool = muteAlarmTool
export const cloudwatchPutLogGroupRetentionTool = putLogGroupRetentionTool
export const cloudwatchPutMetricDataTool = putMetricDataTool
export const cloudwatchQueryLogsTool = queryLogsTool
export const cloudwatchUnmuteAlarmTool = unmuteAlarmTool
