import { useCallback, useContext, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import { UserContext } from "@/context/UserContext";
import { fetchURL } from "@/utils/fetch";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import FoodCalendarInfo from "@/components/FoodCalendarInfo";
import FoodDayCard from "@/components/FoodDayCard";
import SummaryBox from "@/components/Summary";
import { formatISODate } from "@/utils/dates";
import {
  addWeeks,
  convertFoodCalendarResponse,
  countCooks,
  countEaters,
  countEatingAtHome,
  needsAttention,
  type FoodCalendarResponse,
  type FoodCalendarWeek,
  type FoodDayApi,
  type FoodPersonApi,
  weekLabel,
} from "@/utils/foodCalendar";
import { fetchAssignableUsers, type AssignableUser } from "@/utils/users";

/** The Monday of the week containing `date`, in local time. */
function mondayOf(date: Date): Date {
  const weekday = (date.getDay() + 6) % 7; // Sunday-first -> Monday-first
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - weekday);
}

function FoodCalendar() {
  const { user } = useContext(UserContext);
  const [week, setWeek] = useState<FoodCalendarWeek>({
    weekStart: mondayOf(new Date()),
    days: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingDay, setPendingDay] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [people, setPeople] = useState<AssignableUser[]>([]);

  const isAdmin = user?.role === "admin";

  // Only admins may record presence for others, and only admins read /users/.
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchAssignableUsers()
      .then((users) => {
        if (!cancelled) setPeople(users);
      })
      .catch((err) => console.error(err));
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // Stable identity so the initial fetch runs exactly once on mount.
  const loadWeek = useCallback(async (start?: Date) => {
    const requested = start ?? mondayOf(new Date());
    const url = fetchURL(`/chores/food?week=${formatISODate(requested)}`);

    setLoading(true);
    try {
      const res = await fetch(url, { method: "GET", credentials: "include" });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data: FoodCalendarResponse = await res.json();
      setWeek(convertFoodCalendarResponse(data));
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Could not load the food calendar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  async function patchDay(day: FoodDayApi, body: Record<string, unknown>) {
    setPendingDay(day.day);
    try {
      // PATCH returns the refreshed week, so no refetch is needed.
      const res = await fetch(fetchURL("/chores/food"), {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day: day.day,
          week: formatISODate(week.weekStart),
          ...body,
        }),
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data: FoodCalendarResponse = await res.json();
      setWeek(convertFoodCalendarResponse(data));
    } catch (err) {
      console.error(err);
    } finally {
      setPendingDay(null);
    }
  }

  async function togglePresence(day: FoodDayApi, eatingAtHome: boolean) {
    await patchDay(day, { eating_at_home: eatingAtHome });
  }

  async function toggleCooking(
    day: FoodDayApi,
    person: FoodPersonApi,
    cooking: boolean,
  ) {
    // Cooking is a record about a specific eater, so it carries their id.
    await patchDay(day, { cooking, cook_user_id: person.user_id });
  }

  async function togglePresenceFor(
    day: FoodDayApi,
    userId: number,
    eatingAtHome: boolean,
  ) {
    // Note: removing presence deletes the row, and the cook tick lives on it.
    await patchDay(day, { eating_at_home: eatingAtHome, presence_user_id: userId });
  }

  if (!user) return null;

  const canEdit = ["admin", "user"].includes(user.role);
  const today = formatISODate(new Date());
  const todayEntry = week.days.find((day) => day.day === today);
  const todayEaters = todayEntry ? countEaters(todayEntry) : 0;
  const todayCooks = todayEntry ? countCooks(todayEntry) : 0;
  // Two different problems, so they are counted and worded separately: a day
  // nobody is in has no home-cooked meal at all, whereas a day with eaters but
  // no cook has people expecting cooked food that nobody is making.
  const emptyDays = week.days.filter((day) => countEaters(day) === 0).length;
  const noCookDays = week.days.filter((day) => {
    const eaters = countEaters(day);
    return eaters > 0 && countCooks(day) === 0;
  }).length;

  return (
    <div className="w-full flex flex-col items-center gap-6 animate-fade-up animate-duration-500 animate-ease-in-out">
      <div className="w-full max-w-4xl flex flex-col gap-2">
        <h1 className="text-3xl md:text-4xl font-bold text-[#3A2F2F]">
          Food calendar
        </h1>
        <p className="text-[#6A5F5D] text-md md:text-lg">
          Say when you're eating at home — and who's cooking for whom.
        </p>
      </div>

      <FoodCalendarInfo />

      <Card className="w-full max-w-5xl bg-white rounded-3xl shadow-xl p-6 animate-fade-up animate-duration-500 animate-ease-in-out relative">
        <div className="flex flex-col md:flex-row justify-center mb-6 items-center gap-3 relative">
          <div className="flex flex-row items-center gap-3 bg-[#FFF8F2] px-4 py-2 rounded-full shadow-sm border border-[#E8D6C5]">
            <Button
              variant="ghost"
              className="rounded-full p-2 hover:bg-[#E8D6C5] transition"
              onClick={() => loadWeek(addWeeks(week.weekStart, -1))}
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>

            <h2 className="text-xl font-bold text-[#3A2F2F]">
              {weekLabel(week.weekStart)}
            </h2>

            <Button
              variant="ghost"
              className="rounded-full p-2 hover:bg-[#E8D6C5] transition"
              onClick={() => loadWeek(addWeeks(week.weekStart, 1))}
            >
              <ArrowRight className="w-5 h-5" />
            </Button>
          </div>

          {!loading && !error && (
            <span
              className={`text-lg font-semibold ${needsAttention(todayEaters, todayCooks) ? "text-[#B4614A]" : "text-[#6A5F5D]"} md:absolute md:right-6`}
            >
              {todayEaters === 0
                ? "No dinner planned today"
                : todayCooks === 0
                  ? `In today: ${todayEaters} · nobody cooking`
                  : `In today: ${todayEaters} · ${todayCooks} cooking`}
            </span>
          )}

          <div
            className="relative cursor-pointer p-2 rounded-full hover:bg-[#39393912]"
            onClick={() => setShowSummary((prev) => !prev)}
          >
            <Info className="w-5 h-5" />
            {showSummary && (
              <SummaryBox counts={countEatingAtHome(week.days)} />
            )}
          </div>
        </div>

        {!loading && !error && (emptyDays > 0 || noCookDays > 0) && (
          <div className="w-full mb-4 text-sm text-[#B4614A] bg-[#FDF0EA] border border-[#E8C9BC] rounded-xl px-3 py-2 flex flex-col gap-1">
            {emptyDays > 0 && (
              <p className="font-semibold">
                {emptyDays === 1
                  ? "1 day this week has no home-cooked meal planned — source your own that evening."
                  : `${emptyDays} days this week have no home-cooked meal planned — source your own on those evenings.`}
              </p>
            )}
            {noCookDays > 0 && (
              <p className="font-semibold">
                {noCookDays === 1
                  ? "1 day has people signed up but nobody cooking — no cooked meal is arranged."
                  : `${noCookDays} days have people signed up but nobody cooking — no cooked meal is arranged.`}{" "}
                Sort yourself out unless someone ticks a cook.
              </p>
            )}
          </div>
        )}

        {loading && (
          <div className="w-full flex justify-center font-bold">Loading…</div>
        )}
        {!loading && error && (
          <div className="w-full flex justify-center font-bold text-[#3A2F2F]">
            {error}
          </div>
        )}
        {!loading && !error && (
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {week.days.map((day) => (
              <FoodDayCard
                key={day.day}
                day={day}
                canEdit={canEdit}
                pending={pendingDay === day.day}
                onTogglePresence={togglePresence}
                onToggleCooking={toggleCooking}
                canAssignOthers={isAdmin}
                people={people}
                onTogglePresenceFor={togglePresenceFor}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export default FoodCalendar;
