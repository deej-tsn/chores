import type { HomeChoreApi } from "@/utils/homeChores";
import { claimantsOf } from "@/utils/homeChores";
import type { AssignableUser } from "@/utils/users";
import { userLabel } from "@/utils/users";

interface HomeChoreCardProps {
  chore: HomeChoreApi;
  canClaim: boolean;
  pending: boolean;
  onToggleClaim: (chore: HomeChoreApi, claim: boolean) => void;
  /** Admin only: assign or remove a specific person's claim. */
  canAssignOthers?: boolean;
  people?: AssignableUser[];
  onToggleClaimFor?: (chore: HomeChoreApi, userId: number, claim: boolean) => void;
}

export default function HomeChoreCard({
  chore,
  canClaim,
  pending,
  onToggleClaim,
  canAssignOthers = false,
  people = [],
  onToggleClaimFor,
}: HomeChoreCardProps) {
  const claimed = chore.claimed_by.length > 0;
  const claimants = claimantsOf(chore);
  const claimedIds = new Set(claimants.map((c) => c.user_id));
  const addable = people.filter((person) => !claimedIds.has(person.id));

  return (
    <div
      className="w-full rounded-2xl p-4 flex flex-col gap-3 shadow-md border"
      style={{
        backgroundColor: claimed ? "#FFE8C4" : "#FFF8F2",
        borderColor: "#e5ddd5",
        color: "#3A2F2F",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-bold">{chore.chore}</h2>
          {chore.description && (
            <p className="text-sm text-[#6A5F5D]">{chore.description}</p>
          )}
        </div>

        {canClaim && (
          <button
            type="button"
            disabled={pending}
            onClick={() => onToggleClaim(chore, !chore.claimed_by_me)}
            className={`shrink-0 px-3 py-1 rounded-2xl text-sm font-bold shadow-sm transition-colors disabled:opacity-50 ${
              chore.claimed_by_me
                ? "bg-[#FFF8F2] text-[#3A2F2F] border border-[#E8D6C5] hover:bg-[#E8D6C5]"
                : "bg-[#FFB974] text-[#3A2F2F] hover:bg-[#E59D50] hover:text-[#FFF8F2]"
            }`}
          >
            {pending ? "…" : chore.claimed_by_me ? "Leave" : "Join"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1 items-center">
        {claimants.length === 0 ? (
          <span className="text-sm text-[#6A5F5D]">Unassigned</span>
        ) : (
          claimants.map((claimant) => (
            <span
              key={claimant.user_id}
              className="text-xs font-semibold bg-[#FFD7A8] text-[#3A2F2F] rounded-full pl-2 pr-1 py-1 flex items-center gap-1"
            >
              {claimant.name}
              {canAssignOthers && onToggleClaimFor && (
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove ${claimant.name}`}
                  onClick={() => onToggleClaimFor(chore, claimant.user_id, false)}
                  className="w-4 h-4 rounded-full leading-none text-[#B4614A] hover:bg-[#B4614A] hover:text-[#FFF8F2] transition-colors disabled:opacity-50"
                >
                  ×
                </button>
              )}
            </span>
          ))
        )}
      </div>

      {/* Admin cleanup: record somebody who did the job but never tapped Join. */}
      {canAssignOthers && onToggleClaimFor && addable.length > 0 && (
        <select
          value=""
          disabled={pending}
          onChange={(event) => {
            const userId = Number(event.target.value);
            if (Number.isFinite(userId) && userId > 0) {
              onToggleClaimFor(chore, userId, true);
            }
          }}
          className="w-full bg-[#FFF8F2] text-[#3A2F2F] text-sm py-1 px-2 rounded-xl border border-[#E8D6C5] cursor-pointer focus:outline-none focus:border-[#E59D50]"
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
  );
}
