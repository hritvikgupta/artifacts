/**
 * Sim's Schedule block's fields (apps/sim/blocks/blocks/schedule.ts), unchanged but for the AI cron helper
 * (wandConfig), which Artifacts does not have. In Artifacts they are the Start block's: "Run on a schedule"
 * switched on, the same Start that a run by hand begins at starts a run on this timer too, so a schedule can
 * never start a workflow from its middle.
 */
import type { SubBlockConfig } from './types.ts'

/** A schedule field shows only with "Run on a schedule" on (and its own condition, when it has one). */
const ON = { field: 'schedule', value: true } as const

const SCHEDULE: { subBlocks: SubBlockConfig[] } = {
  subBlocks: [
    {
      id: 'scheduleType',
      type: 'dropdown',
      title: 'Run frequency',
      options: [
        { label: 'Every X Minutes', id: 'minutes' },
        { label: 'Hourly', id: 'hourly' },
        { label: 'Daily', id: 'daily' },
        { label: 'Weekly', id: 'weekly' },
        { label: 'Monthly', id: 'monthly' },
        { label: 'Custom (Cron)', id: 'custom' },
      ],
      value: () => 'daily',
      required: true,
      mode: 'trigger',
    },
    { id: 'minutesInterval', type: 'short-input', title: 'Interval (minutes)', placeholder: '15', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'minutes' } },
    { id: 'hourlyMinute', type: 'short-input', title: 'Minute', placeholder: '0-59', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'hourly' } },
    { id: 'dailyTime', type: 'time-input', title: 'Time', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'daily' } },
    {
      id: 'weeklyDay',
      type: 'dropdown',
      title: 'Day of week',
      options: [
        { label: 'Monday', id: 'MON' },
        { label: 'Tuesday', id: 'TUE' },
        { label: 'Wednesday', id: 'WED' },
        { label: 'Thursday', id: 'THU' },
        { label: 'Friday', id: 'FRI' },
        { label: 'Saturday', id: 'SAT' },
        { label: 'Sunday', id: 'SUN' },
      ],
      required: true,
      mode: 'trigger',
      condition: { field: 'scheduleType', value: 'weekly' },
    },
    { id: 'weeklyDayTime', type: 'time-input', title: 'Time', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'weekly' } },
    { id: 'monthlyDay', type: 'short-input', title: 'Day of month', placeholder: '1-31', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'monthly' } },
    { id: 'monthlyTime', type: 'time-input', title: 'Time', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'monthly' } },
    { id: 'cronExpression', type: 'short-input', title: 'Cron expression', placeholder: '0 0 * * *', required: true, mode: 'trigger', condition: { field: 'scheduleType', value: 'custom' } },
    {
      id: 'timezone',
      type: 'dropdown',
      title: 'Timezone',
      searchable: true,
      options: [
        { label: 'UTC', id: 'UTC' },
        { label: 'US Pacific (UTC-8)', id: 'America/Los_Angeles' },
        { label: 'US Mountain (UTC-7)', id: 'America/Denver' },
        { label: 'US Central (UTC-6)', id: 'America/Chicago' },
        { label: 'US Eastern (UTC-5)', id: 'America/New_York' },
        { label: 'US Alaska (UTC-9)', id: 'America/Anchorage' },
        { label: 'US Hawaii (UTC-10)', id: 'Pacific/Honolulu' },
        { label: 'Canada Toronto (UTC-5)', id: 'America/Toronto' },
        { label: 'Canada Vancouver (UTC-8)', id: 'America/Vancouver' },
        { label: 'Mexico City (UTC-6)', id: 'America/Mexico_City' },
        { label: 'São Paulo (UTC-3)', id: 'America/Sao_Paulo' },
        { label: 'Buenos Aires (UTC-3)', id: 'America/Argentina/Buenos_Aires' },
        { label: 'London (UTC+0)', id: 'Europe/London' },
        { label: 'Paris (UTC+1)', id: 'Europe/Paris' },
        { label: 'Berlin (UTC+1)', id: 'Europe/Berlin' },
        { label: 'Amsterdam (UTC+1)', id: 'Europe/Amsterdam' },
        { label: 'Madrid (UTC+1)', id: 'Europe/Madrid' },
        { label: 'Rome (UTC+1)', id: 'Europe/Rome' },
        { label: 'Moscow (UTC+3)', id: 'Europe/Moscow' },
        { label: 'Dubai (UTC+4)', id: 'Asia/Dubai' },
        { label: 'Tel Aviv (UTC+2)', id: 'Asia/Tel_Aviv' },
        { label: 'Cairo (UTC+2)', id: 'Africa/Cairo' },
        { label: 'Johannesburg (UTC+2)', id: 'Africa/Johannesburg' },
        { label: 'India (UTC+5:30)', id: 'Asia/Kolkata' },
        { label: 'Bangkok (UTC+7)', id: 'Asia/Bangkok' },
        { label: 'Jakarta (UTC+7)', id: 'Asia/Jakarta' },
        { label: 'Singapore (UTC+8)', id: 'Asia/Singapore' },
        { label: 'China (UTC+8)', id: 'Asia/Shanghai' },
        { label: 'Hong Kong (UTC+8)', id: 'Asia/Hong_Kong' },
        { label: 'Seoul (UTC+9)', id: 'Asia/Seoul' },
        { label: 'Tokyo (UTC+9)', id: 'Asia/Tokyo' },
        { label: 'Perth (UTC+8)', id: 'Australia/Perth' },
        { label: 'Sydney (UTC+10)', id: 'Australia/Sydney' },
        { label: 'Melbourne (UTC+10)', id: 'Australia/Melbourne' },
        { label: 'Auckland (UTC+12)', id: 'Pacific/Auckland' },
      ],
      value: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
      required: false,
      mode: 'trigger',
      condition: { field: 'scheduleType', value: ['minutes', 'hourly'], not: true },
    },
    { id: 'scheduleInfo', type: 'schedule-info', mode: 'trigger', hideFromPreview: true },
  ],
}

/** The schedule's fields as the Start block holds them: each shows only with "Run on a schedule" on. */
export const SCHEDULE_FIELDS: SubBlockConfig[] = SCHEDULE.subBlocks.map((f) => ({
  ...f,
  condition: f.condition && typeof f.condition === 'object' ? { ...f.condition, and: ON } : ON,
}))

/** Sim's DAY_MAP, parseTimeString and generateCronExpression (apps/sim/lib/workflows/schedules/utils.ts), on a block's values. */
const DAY_MAP: Record<string, number> = { MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6, SUN: 0 }
function parseTimeString(timeString: unknown): [number, number] {
  if (typeof timeString !== 'string' || !timeString.includes(':')) return [9, 0]
  const [hours, minutes] = timeString.split(':').map(Number)
  return [Number.isNaN(hours) ? 9 : hours, Number.isNaN(minutes) ? 0 : minutes]
}
export function scheduleCron(values: Record<string, unknown>): { cron: string; timezone: string } {
  const timezone = typeof values.timezone === 'string' && values.timezone ? values.timezone : 'UTC'
  const n = (v: unknown, fallback: number) => Number.parseInt(String(v ?? '')) || fallback
  switch (values.scheduleType ?? 'daily') {
    case 'minutes':
      return { cron: `*/${n(values.minutesInterval, 15)} * * * *`, timezone }
    case 'hourly':
      return { cron: `${n(values.hourlyMinute, 0)} * * * *`, timezone }
    case 'daily': {
      const [hours, minutes] = parseTimeString(values.dailyTime)
      return { cron: `${minutes} ${hours} * * *`, timezone }
    }
    case 'weekly': {
      const [hours, minutes] = parseTimeString(values.weeklyDayTime)
      return { cron: `${minutes} ${hours} * * ${DAY_MAP[String(values.weeklyDay ?? 'MON')] ?? 1}`, timezone }
    }
    case 'monthly': {
      const [hours, minutes] = parseTimeString(values.monthlyTime)
      return { cron: `${minutes} ${hours} ${n(values.monthlyDay, 1)} * *`, timezone }
    }
    case 'custom': {
      const cron = typeof values.cronExpression === 'string' ? values.cronExpression.trim() : ''
      if (!cron) throw new Error('Custom schedule requires a valid cron expression')
      return { cron, timezone }
    }
    default:
      throw new Error(`Unsupported schedule type: ${String(values.scheduleType)}`)
  }
}
