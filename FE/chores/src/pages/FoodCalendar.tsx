import { useCallback, useContext, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import { UserContext } from "@/context/UserContext";
import { fetchURL } from "@/utils/fetch";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import FoodDayCard from "@/components/FoodDayCard";
import SummaryBox from "@/components/Summary";
import { formatISODate } from "@/utils/dates";
import {
  addWeeks,
  convertFoodCalendarResponse,
  countEatingAtHome,
  countEmptyDays,
  type FoodCalendarResponse,
  type FoodCalendarWeek,
  type FoodDayApi,
  weekLabel,
} from "@/utils/foodCalendar";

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

  async function togglePresence(day: FoodDayApi, eatingAtHome: boolean) {
    setPendingDay(day.day);
    try {
      // PATCH returns the refreshed week, so no refetch is needed.
      const res = await fetch(fetchURL("/chores/food"), {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day: day.day,
          eating_at_home: eatingAtHome,
          week: formatISODate(week.weekStart),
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

  if (!user) return null;

  const canClaim = ["admin", "user"].includes(user.role);
  const today = formatISODate(new Date());
  const todayEntry = week.days.find((day) => day.day === today);
  const emptyDays = countEmptyDays(week.days);

  return (
    <div className="w-full flex flex-col items-center gap-6 animate-fade-up animate-duration-500 animate-ease-in-out">
      <div className="w-full max-w-4xl flex flex-col gap-2">
        <h1 className="text-3xl md:text-4xl font-bold text-[#3A2F2F]">
          Food calendar
        </h1>
        <p className="text-[#6A5F5D] text-md md:text-lg">
          Let everyone know when you're eating at home. Days with nobody signed
          up are left blank rather than assumed.
        </p>
      </div>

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
              className={`text-lg font-semibold ${emptyDays > 0 ? "text-[#E59D50]" : "text-[#6A5F5D]"} md:absolute md:right-6`}
            >
              {todayEntry && todayEntry.eating_at_home.length > 0
                ? `In today: ${todayEntry.eating_at_home.length}`
                : `Days unclaimed: ${emptyDays}`}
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
                canClaim={canClaim}
                pending={pendingDay === day.day}
                onTogglePresence={togglePresence}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export default FoodCalendar;
