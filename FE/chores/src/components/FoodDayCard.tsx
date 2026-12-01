import { Check } from "lucide-react";
import type { FoodDayApi, FoodPersonApi } from "@/utils/foodCalendar";
import {
  countCooks,
  countEaters,
  dayLabel,
  dinnerStatus,
  dinnerStatusLabel,
  weekdayLabel,
} from "@/utils/foodCalendar";
import { parseISODate } from "@/utils/dates";

interface FoodDayCardProps {
  day: FoodDayApi;
  canEdit: boolean;
  pending: boolean;
  onTogglePresence: (day: FoodDayApi, eatingAtHome: boolean) => void;
  onToggleCooking: (day: FoodDayApi, person: FoodPersonApi, cooking: boolean) => void;
}

export default function FoodDayCard({
  day,
  canEdit,
  pending,
  onTogglePresence,
  onToggleCooking,
}: FoodDayCardProps) {
  const date = parseISODate(day.day);
  const eaterCount = countEaters(day);
  const cookCount = countCooks(day);
  const status = dinnerStatus(eaterCount, cookCount);
  const nobodyIn = status === "none";
  const undecided = status === "undecided";

  return (
    <div
      className="w-full rounded-2xl p-4 flex flex-col gap-3 shadow-md border"
      style={{
        backgroundColor: day.eating_at_home_by_me
          ? "#FFE8C4"
          : eaterCount > 0
            ? "#FFF3E3"
            : "#FFF8F2",
        borderColor: undecided ? "#E0A45C" : "#e5ddd5",
        color: "#3A2F2F",
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold">{weekdayLabel(date)}</h2>
        <p className="text-sm text-[#6A5F5D]">{dayLabel(date)}</p>
      </div>

      <p
        className={`text-xs font-bold ${
          nobodyIn || undecided ? "text-[#B4614A]" : "text-[#6A5F5D]"
        }`}
      >
        {dinnerStatusLabel(eaterCount, cookCount)}
      </p>

      {/* The checklist: everyone eating, with the cooks ticked. */}
      <div className="flex flex-col gap-1 grow">
        {nobodyIn ? (
          <span className="text-sm text-[#6A5F5D]">Nobody yet</span>
        ) : (
          day.people.map((person) => {
            const tickable = canEdit;
            return (
              <button
                key={person.user_id}
                type="button"
                disabled={!tickable || pending}
                onClick={() =>
                  onToggleCooking(day, person, !person.cooking)
                }
                title={
                  tickable
                    ? person.cooking
                      ? `${person.name} is cooking — tap to unset`
                      : `Mark ${person.name} as cooking`
                    : `${person.name} is eating`
                }
                className={`flex items-center gap-2 text-left text-sm rounded-xl px-2 py-1 transition-colors ${
                  tickable
                    ? "hover:bg-[#FFE8C4] disabled:opacity-50"
                    : "cursor-default"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-4 h-4 rounded border shrink-0 ${
                    person.cooking
                      ? "bg-[#E59D50] border-[#E59D50] text-[#FFF8F2]"
                      : "bg-white border-[#D8C7B4]"
                  }`}
                >
                  {person.cooking && <Check className="w-3 h-3" />}
                </span>
                <span
                  className={
                    person.cooking
                      ? "font-bold text-[#3A2F2F]"
                      : "text-[#6A5F5D]"
                  }
                >
                  {person.name}
                </span>
                {person.cooking && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#B4614A]">
                    cooking
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {canEdit && (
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
