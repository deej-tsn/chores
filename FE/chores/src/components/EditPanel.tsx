import { useContext, useEffect, useState } from "react";
import { editPanelContext } from "../context/EditContext";
import {
  convertDataToTimeTableType,
  formatDate,
  type TimetableData,
  type TimetableResponse,
} from "../utils/timetable";
import { UserContext } from "../context/UserContext";
import { MdCancel } from "react-icons/md";
import { fetchURL } from "@/utils/fetch";
import {
  fetchAssignableUsers,
  userLabel,
  type AssignableUser,
} from "@/utils/users";

interface EditPanelProps {
  week: Date
  setTimetable: (data: TimetableData) => void;
}

/** Sentinel for "leave the slot empty" in the admin picker. */
const UNASSIGNED = "";

export default function EditPanel({week, setTimetable }: EditPanelProps) {
  const { showEditPanel, setEditPanelState } = useContext(editPanelContext);
  const { user } = useContext(UserContext);
  const [people, setPeople] = useState<AssignableUser[]>([]);

  const isAdmin = user?.role === "admin";

  // Only admins may assign others, and only admins may read the user list.
  useEffect(() => {
    if (!isAdmin || !showEditPanel) return;
    let cancelled = false;
    fetchAssignableUsers()
      .then((users) => {
        if (!cancelled) setPeople(users);
      })
      .catch((err) => console.error(err));
    return () => {
      cancelled = true;
    };
  }, [isAdmin, showEditPanel]);

  async function patchDay(event: React.FormEvent) {
    event.preventDefault();
    const formData = new FormData(event.target as HTMLFormElement);

    const base = {
      dayID: showEditPanel!.id ?? -1,
      week: formatDate(week),
    };

    let data: Record<string, unknown>;

    if (isAdmin) {
      // Admin path: address the chosen person by id, or explicitly clear.
      const choice = String(formData.get("assign") ?? UNASSIGNED);
      data =
        choice === UNASSIGNED
          ? { ...base, clear_assignment: true }
          : { ...base, assigned_user_id: Number(choice) };
    } else {
      // Original self-service contract, unchanged: non-empty means "me".
      data = formData.get("assign") !== ""
        ? { ...base, assign_to_self: true }
        : base;
    }

    try {
      const res = await fetch(fetchURL(`/chores/dog-walking`), {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const updatedData: TimetableResponse = await res.json();
      setTimetable(convertDataToTimeTableType(updatedData));
      setEditPanelState(undefined);
    } catch (err) {
      console.error(err);
    }
  }

  if (!showEditPanel) return null;

  const currentName = showEditPanel.assigneeName;
  const currentId = showEditPanel.assigneeId;

  // The picker's options arrive asynchronously. If the slot's current holder is
  // not (yet) in that list, the <select> has no matching option, the browser
  // falls back to the first one ("Unassigned"), and pressing Update would clear
  // the slot instead of keeping it. Render the holder as an option so the
  // default value always resolves to something real.
  const holderMissingFromList =
    isAdmin && currentId != null && !people.some((p) => p.id === currentId);

  // Belt and braces: do not allow a submit that could be based on an incomplete
  // option list.
  const optionsReady = !isAdmin || people.length > 0 || currentId == null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed top-0 left-0 w-screen h-screen z-10 backdrop-blur-sm bg-black/20"></div>

      {/* Panel */}
      <div className="z-20 w-11/12 md:w-96 h-fit fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-3xl shadow-xl p-6 animate-fadeIn flex flex-col gap-4">
        <div className="w-full h-fit flex relative items-center justify-center">
          <h1 className="text-xl font-bold text-[#3A2F2F]">{`${showEditPanel.dayOfWeek} - ${showEditPanel.shift}`}</h1>
          {/* Close button */}
          <button
            className="absolute right-0 text-2xl text-[#E59D50] font-bold hover:text-[#FFB974] transition-colors"
            onClick={() => setEditPanelState(undefined)}
          >
            <MdCancel />
          </button>
        </div>

        {/* Who holds it now — the panel is bookkeeping, so show the record. */}
        <p className="text-center text-sm text-[#6A5F5D]">
          {currentName ? (
            <>Currently <span className="font-bold text-[#3A2F2F]">{currentName}</span></>
          ) : (
            "Nobody assigned"
          )}
        </p>

        {/* Form */}
        <form
          className="flex flex-col items-center gap-4 w-full"
          onSubmit={patchDay}
        >
          <div className="flex flex-col w-full items-center gap-2">
            <h1 className="text-lg font-bold text-[#3A2F2F]">
              {isAdmin ? "Who's on this?" : "Assign To:"}
            </h1>
            <select
              id="assign"
              name="assign"
              defaultValue={
                isAdmin
                  ? (showEditPanel.assigneeId ?? UNASSIGNED)
                  : (currentName ? user?.first_name : UNASSIGNED)
              }
              className="w-full bg-[#FFF8F2] text-[#3A2F2F] py-2 px-3 rounded-2xl border border-[#FFD7A8] cursor-pointer focus:outline-none focus:border-[#E59D50] transition-colors"
            >
              <option value={UNASSIGNED}>Unassigned</option>
              {isAdmin ? (
                <>
                  {holderMissingFromList && currentId != null && (
                    <option value={currentId}>
                      {currentName ?? `User ${currentId}`}
                    </option>
                  )}
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {userLabel(person)}
                    </option>
                  ))}
                </>
              ) : (
                <option value={user?.first_name}>{user?.first_name}</option>
              )}
            </select>
            {isAdmin && people.length === 0 && (
              <p className="text-xs text-[#6A5F5D]">Loading people…</p>
            )}
          </div>

          <button
            type="submit"
            disabled={!optionsReady}
            className="w-full bg-[#FFB974] text-[#3A2F2F] font-bold py-2 rounded-2xl shadow-md hover:bg-[#E59D50] hover:text-[#FFF8F2] transition-colors disabled:opacity-50"
          >
            Update
          </button>
        </form>
      </div>
    </>
  );
}
