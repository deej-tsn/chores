import type { FoodDayApi } from "@/utils/foodCalendar";
import {
  dayLabel,
  dinnerStatus,
  dinnerStatusLabel,
  weekdayLabel,
} from "@/utils/foodCalendar";
import { parseISODate } from "@/utils/dates";

interface FoodDayCardProps {
  day: FoodDayApi;
  canClaim: boolean;
  pending: boolean;
  onTogglePresence: (day: FoodDayApi, eatingAtHome: boolean) => void;
}

export default function FoodDayCard({
  day,
  canClaim,
  pending,
  onTogglePresence,
}: FoodDayCardProps) {
  const date = parseISODate(day.day);
  const eaterCount = day.eating_at_home.length;
  const someoneIsIn = eaterCount > 0;
  // Derived, never stored: the eating set is the cooking set.
  const status = dinnerStatus(eaterCount);

  return (
    <div
      className="w-full rounded-2xl p-4 flex flex-col gap-3 shadow-md border"
      style={{
        backgroundColor: day.eating_at_home_by_me
          ? "#FFE8C4"
          : someoneIsIn
            ? "#FFF3E3"
            : "#FFF8F2",
        borderColor: "#e5ddd5",
        color: "#3A2F2F",
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold">{weekdayLabel(date)}</h2>
        <p className="text-sm text-[#6A5F5D]">{dayLabel(date)}</p>
      </div>

      <p
        className={`text-xs font-bold ${
          status === "none" ? "text-[#B4614A]" : "text-[#6A5F5D]"
        }`}
      >
        {dinnerStatusLabel(eaterCount)}
      </p>

      <div className="flex flex-wrap gap-1 grow content-start">
        {!someoneIsIn ? (
          <span className="text-sm text-[#6A5F5D]">Nobody yet</span>
        ) : (
          day.eating_at_home.map((name, index) => (
            <span
              // Names are not unique keys, so the index is part of the key.
              key={`${name}-${index}`}
              className="text-xs font-semibold bg-[#FFD7A8] text-[#3A2F2F] rounded-full px-2 py-1"
            >
              {name}
            </span>
          ))
        )}
      </div>

      {canClaim && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onTogglePresence(day, !day.eating_at_home_by_me)}
          className={`w-full shrink-0 px-3 py-1 rounded-2xl text-sm font-bold shadow-sm transition-colors disabled:opacity-50 ${
            day.eating_at_home_by_me
              ? "bg-[#FFF8F2] text-[#3A2F2F] border border-[#E8D6C5] hover:bg-[#E8D6C5]"
              : "bg-[#FFB974] text-[#3A2F2F] hover:bg-[#E59D50] hover:text-[#FFF8F2]"
          }`}
        >
          {pending ? "…" : day.eating_at_home_by_me ? "I'm out" : "I'm in"}
        </button>
      )}
    </div>
  );
}
