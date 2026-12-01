import { addDays, parseISODate } from "@/utils/dates";

/** One day as returned by `GET /chores/food`. */
export type FoodDayApi = {
  day: string;
  eating_at_home: string[];
  eating_at_home_by_me: boolean;
};

/** Payload of `GET /chores/food` and `PATCH /chores/food`. */
export type FoodCalendarResponse = {
  weekStart: string;
  days: FoodDayApi[];
};

/** The UI-side week: `weekStart` parsed into a local `Date`. */
export type FoodCalendarWeek = {
  weekStart: Date;
  days: FoodDayApi[];
};

export const DAYS_IN_WEEK = 7;

// Date maths comes from `utils/dates.ts` rather than `timetable.ts`: that module
// is deliberately dog-rota specific (see plan/home-chores.md §11), and a second
// consumer would make the next split harder.
export function addWeeks(date: Date, count: number): Date {
  return addDays(date, count * DAYS_IN_WEEK);
}

export function convertFoodCalendarResponse(
  data: FoodCalendarResponse,
): FoodCalendarWeek {
  return { weekStart: parseISODate(data.weekStart), days: data.days };
}

export function weekLabel(weekStart: Date): string {
  const weekEnd = addDays(weekStart, DAYS_IN_WEEK - 1);
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  return `${weekStart.toLocaleDateString(undefined, options)} – ${weekEnd.toLocaleDateString(undefined, options)}`;
}

/** "Monday", "Tuesday", ... for a day cell heading. */
export function weekdayLabel(day: Date): string {
  return day.toLocaleDateString(undefined, { weekday: "long" });
}

/** "5 Jan" for a day cell subheading. */
export function dayLabel(day: Date): string {
  return day.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * What dinner looks like on a day, derived purely from how many people are in.
 *
 * The simple contract: the eating set *is* the cooking set.
 *   - nobody in   → no dinner is happening, everyone sources their own
 *   - one person  → that person cooks for themselves, nobody else expects food
 *   - two or more → they share the cooking between them
 *
 * Nothing is stored for this; it is a function of the eater count.
 */
export type DinnerStatus = "none" | "solo" | "shared";

export function dinnerStatus(eaterCount: number): DinnerStatus {
  if (eaterCount === 0) return "none";
  if (eaterCount === 1) return "solo";
  return "shared";
}

/** Short label for a day card. "No dinner planned" is the one that matters. */
export function dinnerStatusLabel(eaterCount: number): string {
  switch (dinnerStatus(eaterCount)) {
    case "none":
      return "No dinner planned";
    case "solo":
      return "Cooking for one";
    case "shared":
      return `${eaterCount} sharing the cooking`;
  }
}

/**
 * How many days each person is eating at home — for the `Summary` popover.
 *
 * Per person, not per day: the useful question across a week is "how often is
 * Alice in?", which is what `countClaimants` answers for home chores.
 */
export function countEatingAtHome(days: FoodDayApi[]): Record<string, number> {
  return days.reduce<Record<string, number>>((counts, day) => {
    day.eating_at_home.forEach((name) => {
      counts[name] = (counts[name] ?? 0) + 1;
    });
    return counts;
  }, {});
}

