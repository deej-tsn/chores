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
            Signing up for a day means you are in for dinner. Tick whoever is
            cooking from the people who are in — the cook is always chosen from
            that list, never alongside it.
          </p>

          <div className="rounded-xl bg-[#FFF3E3] border border-[#E8D6C5] px-3 py-2 flex flex-col gap-1">
            <p className="font-bold text-[#3A2F2F]">
              What counts as eating at home
            </p>
            <p className="text-[#6A5F5D]">
              Anything you'll eat at home that evening: food you cook yourself,
              food someone else who is in that day cooks, leftovers, or
              something ordered in. <strong>You do not have to be cooking to be
              in.</strong>
            </p>
            <p className="text-[#6A5F5D]">
              The working assumption is that anyone who is in is either eating
              their own food or food made by someone else who is in that day —
              so ticking someone as the cook means "there is shared food
              tonight".
            </p>
          </div>

          <ul className="flex flex-col gap-2">
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">Nobody in</span>
              <span className="text-[#6A5F5D]">
                — no dinner is happening. Everyone sources their own. This is
                the default, so if you want dinner, say so.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">In, but nobody ticking cooking</span>
              <span className="text-[#6A5F5D]">
                — no <em>shared</em> meal is arranged. It does not mean there is
                no food: if you are on leftovers or ordering in, you are sorted.
                It is the warning for anyone quietly counting on someone else's
                cooking.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">One person in</span>
              <span className="text-[#6A5F5D]">
                — they cook for themselves. Nobody else should expect food that
                evening.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 font-bold">Several in</span>
              <span className="text-[#6A5F5D]">
                — tick who is cooking: one person for the group, or everyone for
                themselves. The card shows how many are cooking out of how many
                are in.
              </span>
            </li>
          </ul>

          <p className="text-[#6A5F5D] border-t border-[#E8D6C5] pt-3">
            This is a tracker, not a rota: it records what is happening rather
            than assigning it. Check the page before assuming dinner is on — a
            day showing{" "}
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
