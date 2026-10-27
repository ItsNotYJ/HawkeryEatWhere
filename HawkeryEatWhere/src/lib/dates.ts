// Calendar dates cross the closure logic as ISO yyyy-mm-dd strings.
// String comparison then follows calendar order, which keeps date decisions free of
// time zone offsets. Local calendar dates are used for "today", not UTC dates.
import type { ClosurePeriod } from './centreData/models'

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

// Format a Date as the local calendar date, for example 2026-10-19.
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Today in the user's local calendar. Tests pass a fixed Date instead.
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now)
}

// Shift an ISO calendar date by a whole number of days, forwards or backwards.
export function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))

  return shifted.toISOString().slice(0, 10)
}

// Whole days from one ISO date to another. Negative when the second date is earlier.
export function daysBetweenIso(from: string, to: string): number {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number)
  const [toYear, toMonth, toDay] = to.split('-').map(Number)
  const start = Date.UTC(fromYear, fromMonth - 1, fromDay)
  const end = Date.UTC(toYear, toMonth - 1, toDay)

  return Math.round((end - start) / 86400000)
}

// True when both ends of a closure period are confirmed.
// Callers must ignore any other period when deciding whether a centre is closed.
export function isConfirmedPeriod(
  period: ClosurePeriod,
): period is ClosurePeriod & { startDate: string; endDate: string } {
  return period.startDate !== null && period.endDate !== null
}
