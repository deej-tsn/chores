import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";

/**
 * Explains the food calendar's social contract.
 *
 * The whole point of the section is that "silence is not an answer": a day with
 * nobody signed up means no dinner is happening, not "probably fine". That rule
 * is only useful if people know it, so it is stated here rather than assumed.
 */
export default function FoodCalendarInfo() {
  const [open, setOpen] = useState(false);

  return (
    <div className="w-full max-w-4xl rounded-2xl bg-[#FFF8F2] border border-[#E8D6C5] shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 font-bold text-[#3A2F2F]">
          <Info className="w-4 h-4 shrink-0" />
          How this works
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#6A5F5D] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-4 flex flex-col gap-3 text-sm text-[#3A2F2F]">
          <p className="text-[#6A5F5D]">
            Signing up for a day is a promise, not a preference: you are in for
            dinner <strong>and</strong> you are part of making it.
          </p>

          <ul className="flex flex-col gap-2">
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">Nobody signed up</span>
              <span className="text-[#6A5F5D]">
                — no dinner is happening. Everyone sources their own. This is
                the default, so if you want dinner, say so.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">One person</span>
              <span className="text-[#6A5F5D]">
                — they cook for themselves. Nobody else should expect food that
                evening.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">Two or more</span>
              <span className="text-[#6A5F5D]">
                — everyone who is in shares the cooking between them. The
                calendar shows how many are sharing so nobody ends up doing it
                alone by accident.
              </span>
            </li>
          </ul>

          <p className="text-[#6A5F5D] border-t border-[#E8D6C5] pt-3">
            Check this page before assuming dinner is on. A day showing{" "}
            <span className="font-semibold text-[#3A2F2F]">
              No dinner planned
            </span>{" "}
            means exactly that.
          </p>
        </div>
      )}
    </div>
  );
}
