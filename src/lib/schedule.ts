import { useSyncExternalStore } from 'react';
import { COMMUNITIES, CUTOFF_HOUR, DEFAULT_SCHEDULE, URGENT_HOUR, type Community } from './constants';
import { lakesideNow, toIsoDate } from './format';
import type { ScheduleDay } from './types';

export function isCommunity(name: string | null | undefined): name is Community {
  return !!name && (COMMUNITIES as readonly string[]).includes(name);
}

/** Communities switched off have no route day. */
const activeDays = (rows: ScheduleDay[]): Record<string, number> =>
  Object.fromEntries(rows.filter((r) => r.active).map((r) => [r.community, r.weekday]));

/**
 * Collection weekday per community. Starts from the built-in days and is replaced by the
 * coordinator's schedule as soon as the app has loaded it (see SessionProvider).
 */
let weekdays = activeDays(DEFAULT_SCHEDULE);
const listeners = new Set<() => void>();

/** Use the coordinator's schedule. */
export function setSchedule(rows: ScheduleDay[]) {
  weekdays = activeDays(rows);
  listeners.forEach((cb) => cb());
}

/** Re-render when the schedule changes. */
export function useSchedule() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => weekdays,
    () => weekdays,
  );
}

/** Weekday (0 = Sunday) a community's route runs on, or null if it has no route. */
export function routeWeekday(community: string | null | undefined): number | null {
  return community && community in weekdays ? weekdays[community] : null;
}

function parseDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The moment changes to a route day lock: CUTOFF_HOUR the evening before. */
export function cutoffFor(routeDate: string) {
  const d = parseDate(routeDate);
  d.setDate(d.getDate() - 1);
  d.setHours(CUTOFF_HOUR, 0, 0, 0);
  return d;
}

export function isPastCutoff(routeDate: string, now = lakesideNow()) {
  return now >= cutoffFor(routeDate);
}

/**
 * A route date the donor has just missed: sign-up has closed but the route day hasn't
 * passed yet (from 8 PM the night before through the route day). Null otherwise.
 */
export function missedRouteDate(community: string | null | undefined, now = lakesideNow()) {
  const weekday = routeWeekday(community);
  if (weekday == null) return null;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < 2; i++) {
    const iso = toIsoDate(d);
    if (d.getDay() === weekday && isPastCutoff(iso, now)) return iso;
    d.setDate(d.getDate() + 1);
  }
  return null;
}

/** True from URGENT_HOUR the night before through the route day itself. */
export function isUrgent(routeDate: string, now = lakesideNow()) {
  const from = cutoffFor(routeDate);
  from.setHours(URGENT_HOUR, 0, 0, 0);
  return now >= from && routeDate >= toIsoDate(now);
}

/** The next `count` route dates for a community that are still open for changes. */
export function upcomingRouteDates(community: string | null | undefined, count = 3, now = lakesideNow()) {
  const weekday = routeWeekday(community);
  if (weekday == null) return [];
  const dates: string[] = [];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (dates.length < count) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== weekday) continue;
    const iso = toIsoDate(d);
    if (!isPastCutoff(iso, now)) dates.push(iso);
  }
  return dates;
}

/** The next `days` days of every community's route, soonest first. */
export function upcomingRouteDays(days = 14, now = lakesideNow()) {
  const out: { community: Community; route_date: string }[] = [];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i <= days; i++) {
    const iso = toIsoDate(d);
    for (const c of COMMUNITIES) if (weekdays[c] === d.getDay()) out.push({ community: c, route_date: iso });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function todayIso(now = lakesideNow()) {
  return toIsoDate(now);
}
