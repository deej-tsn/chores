import { addDays, parseISODate } from "@/utils/dates";

/** One eater on one day, as returned by `GET /chores/food`. */
export type FoodPersonApi = {
  user_id: number;
  name: string;
  cooking: boolean;
};

/** One day as returned by `GET /chores/food`. */
export type FoodDayApi = {
  day: string;
  people: FoodPersonApi[];
  eating_at_home_by_me: boolean;
  cooking_by_me: boolean;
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
 * What dinner looks like on a day.
 *
 * Cooks are always a subset of the eaters (enforced by the API), so the whole
 * range from "everyone fends for themselves" to "one person cooks" is just a
 * subset size — there is no case list to maintain.
 *
 *   eaters 0            -> none       no dinner is happening
 *   eaters > 0, cooks 0 -> undecided  no *shared* meal is arranged. Not the same
 *                                     as "no food": those in may be on leftovers
 *                                     or ordering in. It is the warning for anyone
 *                                     counting on someone else's cooking.
 *   eaters 1, cooks 1   -> solo       one person cooks for themselves
 *   cooks == eaters     -> everyone   all cooking for themselves
 *   otherwise           -> shared     some of them cooking for the group
 */
export type DinnerStatus = "none" | "undecided" | "solo" | "everyone" | "shared";

export function dinnerStatus(eaterCount: number, cookCount: number): DinnerStatus {
  if (eaterCount === 0) return "none";
  if (cookCount === 0) return "undecided";
  if (eaterCount === 1) return "solo";
  if (cookCount >= eaterCount) return "everyone";
  return "shared";
}

/** Short label for a day card. "Nobody's cooking yet" is the one that matters. */
export function dinnerStatusLabel(eaterCount: number, cookCount: number): string {
  switch (dinnerStatus(eaterCount, cookCount)) {
    case "none":
      return "No dinner planned";
    case "undecided":
      return "No one cooking";
    case "solo":
      return "Cooking for one";
    case "everyone":
      return "Everyone cooking for themselves";
    case "shared":
      return `${cookCount} of ${eaterCount} cooking`;
  }
}

/** `true` when the day needs attention — either no dinner, or nobody cooking. */
export function needsAttention(eaterCount: number, cookCount: number): boolean {
  const status = dinnerStatus(eaterCount, cookCount);
  return status === "none" || status === "undecided";
}

export function countEaters(day: FoodDayApi): number {
  return day.people.length;
}

export function countCooks(day: FoodDayApi): number {
  return day.people.filter((person) => person.cooking).length;
}

/**
 * How many days each person is eating at home — for the `Summary` popover.
 *
 * Per person, not per day: the useful question across a week is "how often is
 * Alice in?", which is what `countClaimants` answers for home chores.
 */
export function countEatingAtHome(days: FoodDayApi[]): Record<string, number> {
  return days.reduce<Record<string, number>>((counts, day) => {
    day.people.forEach((person) => {
      counts[person.name] = (counts[person.name] ?? 0) + 1;
    });
    return counts;
  }, {});
}

/**
 * How many days each person is cooking.
 *
 * Not yet a fairness measure — the window algorithm that suggests a cook from
 * whoever has cooked least so far is deliberately deferred (see
 * plan/food-calendar.md §16.3). This only reports what has been recorded.
 */
export function countCooking(days: FoodDayApi[]): Record<string, number> {
  return days.reduce<Record<string, number>>((counts, day) => {
    day.people
      .filter((person) => person.cooking)
      .forEach((person) => {
        counts[person.name] = (counts[person.name] ?? 0) + 1;
      });
    return counts;
  }, {});
}
