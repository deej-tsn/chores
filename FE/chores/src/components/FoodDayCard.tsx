import { Check } from "lucide-react";
import type { FoodDayApi, FoodPersonApi } from "@/utils/foodCalendar";
import type { AssignableUser } from "@/utils/users";
import { userLabel } from "@/utils/users";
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
  /** Admin only: record presence for somebody else. */
  canAssignOthers?: boolean;
  people?: AssignableUser[];
  onTogglePresenceFor?: (
    day: FoodDayApi,
    userId: number,
    eatingAtHome: boolean,
  ) => void;
}

export default function FoodDayCard({
  day,
  canEdit,
  pending,
  onTogglePresence,
  onToggleCooking,
  canAssignOthers = false,
  people = [],
  onTogglePresenceFor,
}: FoodDayCardProps) {
  const date = parseISODate(day.day);
  const eaterCount = countEaters(day);
  const cookCount = countCooks(day);
  const status = dinnerStatus(eaterCount, cookCount);
  const nobodyIn = status === "none";
  const undecided = status === "undecided";

  const eatingIds = new Set(day.people.map((person) => person.user_id));
  const addable = people.filter((person) => !eatingIds.has(person.id));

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

      {/* Admin cleanup: record somebody who forgot to tap, or take them off. */}
      {canAssignOthers && onTogglePresenceFor && (
        <div className="flex flex-col gap-1">
          {day.people.map((person) => (
            <button
              key={`remove-${person.user_id}`}
              type="button"
              disabled={pending}
              onClick={() => onTogglePresenceFor(day, person.user_id, false)}
              className="text-[11px] text-[#B4614A] hover:underline text-left disabled:opacity-50"
            >
              Remove {person.name}
            </button>
          ))}
          {addable.length > 0 && (
            <select
              value=""
              disabled={pending}
              onChange={(event) => {
                const userId = Number(event.target.value);
                if (Number.isFinite(userId) && userId > 0) {
                  onTogglePresenceFor(day, userId, true);
                }
              }}
              className="w-full bg-[#FFF8F2] text-[#3A2F2F] text-xs py-1 px-2 rounded-xl border border-[#E8D6C5] cursor-pointer focus:outline-none focus:border-[#E59D50]"
            >
              <option value="">+ Add someone…</option>
              {addable.map((person) => (
                <option key={person.id} value={person.id}>
                  {userLabel(person)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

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
