# Plan: admin assign-to-others across all three sections

**Status:** proposed — §9 lists the decisions needed before commit 1
**Branch:** `feat/admin-assign` (suggested)
**Date:** 2026-12
**Scope:** `BE/`, `FE/chores/`, docs

---

## 1. The ask

Admins should be able to assign **anyone** to **any chore or event**: a dog-rota slot, a home
chore, and a food-calendar day.

This is the gap already named in `README.md` → Known gaps and in `plan/home-chores.md` §16
("Admin assign-to-others for both chore types"). It is not a new idea; it is a deferred one.

## 2. Current state — and the three things that block it

| Section | Write contract today | Response identity |
| --- | --- | --- |
| Dog rota | `{ dayID, assign_to_self: bool \| None, week }` — self or clear | `assigned: str \| None` — **first name only** |
| Home chores | `{ assignmentID, claimed: bool, period }` — self only | `claimed_by: list[str]` — **first names only** |
| Food calendar | `eating_at_home` self; `cooking` + `cook_user_id` **already any eater** | `people: [{user_id, name, cooking}]` ✓ |

### 2.1 The dog rota's `canEdit` gate blocks the whole interaction

`MergedDayCell.tsx` refuses to open the edit panel at all unless the slot is empty or already
yours:

```ts
function canEdit(shift: Shift) {
  return !shift.assignee || shift.assignee === user?.first_name;
}
```

An admin literally cannot click a slot belonging to someone else. This is not a permission check
the API would reject — the click never happens. So the first change is making that gate
role-aware: admins may click anything, everyone else keeps the current rule.

### 2.2 The affordance already exists and is misleading

`EditPanel.tsx` renders an **"Assign To:"** `<select>` whose only options are *Unassigned* and the
current user. It looks like a person picker and behaves like a toggle. That is the natural place to
extend — but note the submit handler:

```ts
if (formData.get("assign") !== "") { data = { assign_to_self: true, ...data }; }
```

Any non-empty selection collapses to `assign_to_self: true`. Adding other people to that list
without changing the request shape would silently assign **you** instead of the person selected.

### 2.3 Names are not keys, and two sections don't send ids

The dog rota and home chores return first names as plain strings. Consequences:

- An admin cannot address a specific person to assign (the API takes no id).
- Two people with the same first name are indistinguishable — the same trap the food calendar
  already solved with `FoodPersonPublic.user_id`, and which `test_food_calendar.py` pins with a
  two-Sams test.

Exposing `user_id` is therefore a prerequisite, not a nicety.

## 3. The UX challenges

This is the part that needs deciding before any code. Ordered by how much trouble they cause.

### 3.1 "Is this click about me, or about someone else?" — mode ambiguity

Three candidate interaction models:

| Model | How it works | Verdict |
| --- | --- | --- |
| **A. Target picker** | The existing panel gains a full person list. One action = one explicit decision. | **Good for the dog rota** (exclusive, consequential) |
| **B. Act-as mode** | A global "Viewing as: Dempsey ▾"; every click then means "as that person". | **Avoid.** Every page's semantics become conditional, it is easy to forget which mode you are in, and it turns one permission change into an app-wide state machine |
| **C. Per-person chips** | Each person is a chip; admins tap a chip to toggle their membership. | **Good for home chores and food** (multi-person) |

Recommendation: **A for the dog rota, C for the other two, never B.** That also keeps the three
sections from gaining a fourth interaction idiom — they already have three (modal, inline button,
checklist).

### 3.2 Exclusive vs shared: *replace* is not *add*

The dog rota is `UNIQUE(day, time)` — one walker. Assigning Bob to Alice's slot **displaces
Alice**, and Alice is not told. The panel must show the current occupant and say what will happen:

> Saturday · Morning — currently **Alice**
> Assign to: [ Bob ▾ ]
> *This will replace Alice.*

Home chores and food are the opposite: adding Bob is additive and harmless. Do not use the same
copy or the same confirm for both — one is destructive, the other is not.

### 3.3 Removing someone else's commitment is socially different from adding

"Join" (for yourself) and "Remove Alice" (for someone else) are not symmetric actions, and the
current single `Join`/`Leave` button cannot express the difference. Removing another adult's
commitment should look and feel different — a distinct, quieter control with a confirmation, not
the same button they use for themselves.

### 3.4 Food calendar: *presence* is a claim about intent; *cooking* is a record of fact

This is the subtlest one and it is already half-resolved in the code.

- "Bob is **cooking**" is a factual record of an arrangement someone made. An admin recording it is
  fine — that is why `cook_user_id` already allows it.
- "Bob is **eating at home**" is a claim about Bob's plans. An admin asserting it is a different
  act: it commits Bob to a cooked meal and, by the house rule, to contributing to the cooking.

Options: (a) presence stays self-only and only cooking is assignable; (b) admins may set presence
but the UI marks it "set by Dempsey"; (c) no distinction. **Needs a decision (§9 Q1).**

### 3.5 Who is even assignable?

`GET /users/` returns every `UserDB`, including the shared `guest@example.com` account and any
`read-only-user` who signed up but cannot write. Assigning a chore to those is meaningless, and
assigning anything to the shared guest account is actively wrong.

The picker should list **only `admin` and `user` roles**, and the API should reject anything else
with a 400 rather than silently accepting it.

### 3.6 Discoverability and the two-audience problem

If admins get a picker and everyone else does not, both audiences need the difference to be legible:

- A non-admin must not be left wondering why a cell is inert (today it simply does nothing).
- An admin must be able to tell they are acting with elevated reach, or they will assume a click
  only affects themselves.

The panel heading carrying "currently **Alice**" plus an explicit *Assign to* label does most of
this. A separate "admin mode" badge is probably overkill for a household.

### 3.7 Silent assignment

Assigning someone else is invisible to them until the 09:00 email (which already lists the dog
rota and today's eaters). Options: leave it (cheap), show "assigned by" in the UI (needs a column),
or notify (needs a new email path). Recommend **leave it for now** and revisit if it causes
friction — the daily email is already the notification channel.

### 3.8 Concurrency

Two admins assigning the same slot at once: last write wins, silently. For a four-person household
this is acceptable; optimistic locking is not worth it. Worth stating so nobody "fixes" it later by
accident.

### 3.9 Undo

An admin can mis-assign in one tap and there is no undo. Cheapest mitigation is not an undo stack
but a reversible affordance: the panel always shows the current occupant, so correcting is one more
tap in the same place. Note `Snackbar.tsx` / `SnackbarContext.ts` exist as unused scaffolding — and
`SnackbarContext` exports a second `EditPanelProvider` that must **not** be mounted (see
`FE/chores/AGENTS.md`). Repurposing it for an undo toast is more risk than it is worth.

### 3.10 Deploy skew — learned the hard way this week

`scripts/release.sh` publishes the **frontend first**, then recreates the API. During that window
the new SPA talks to the old API. A new field like `assigned_user_id` sent to an API that only
understands `assign_to_self` would be **silently ignored** — the admin taps Assign, the request
returns 200, and nothing changes.

Mitigation, in order of preference:

1. **Keep `assign_to_self` working** alongside `assigned_user_id`, so either version of the SPA
   works against either version of the API. Then deploy order is irrelevant.
2. Add the new behaviour to the release smoke test so a mismatch is caught.

Do **not** rely on "they deploy together" — this week proved they do not, in effect.

## 4. Proposed interaction model

### 4.1 Dog rota (exclusive → picker + replace confirm)

- `MergedDayCell.canEdit()` becomes: admins may open any slot; others keep `!assignee || mine`.
- `EditPanel`'s select is populated from `GET /users/` filtered to `admin`/`user`, keyed by id.
- Panel shows the current occupant and, when occupied, the replace warning from §3.2.
- Clearing stays available (select "Unassigned").

### 4.2 Home chores (shared → per-person chips)

- `claimed_by` becomes `[{user_id, name}]`.
- Chips render for each claimant. For admins, each chip gains a small remove control with a
  confirmation; an "Add person" control lists remaining assignable users.
- Non-admins keep the existing single Join/Leave button, untouched.

### 4.3 Food calendar (already partly there)

- Cooking stays as-is (`cook_user_id`).
- Presence: depends on §9 Q1.

## 5. API changes

```python
# Dog rota — additive, backward compatible (§3.10)
class UpdateTimetableRequest(BaseModel):
    dayID: int
    week: date
    assign_to_self: bool | None = None      # keep: old SPA, self-service
    assigned_user_id: int | None = None     # new: admin only, null = clear

class TimetablePublic(BaseModel):
    id: int
    day: date
    time: TimeSlot
    assigned: str | None                    # keep for display
    assigned_user_id: int | None            # new, for addressing
```

- `assigned_user_id` requires `role == "admin"`; `user` sending it → 401 (existing convention).
- Target must exist and have role in `{admin, user}` → else 400.
- Both fields supplied → 400 (ambiguous), not "last one wins".

```python
class HomeChorePerson(BaseModel):
    user_id: int
    name: str

class HomeChorePublic(BaseModel):
    ...
    claimed_by: list[HomeChorePerson]        # was list[str]
    claimed_by_me: bool
```

- `UpdateHomeChoreRequest` gains `target_user_id: int | None = None` (admin only). Absent = self, so
  the current contract is unchanged.

## 6. Risks

| Risk | Mitigation |
| --- | --- |
| `claimed_by`/`assigned` shape change breaks the live SPA | Additive fields only; deploy skew handled by §3.10 |
| Admin accidentally reassigns an occupied dog slot | Show current occupant + replace warning |
| Admin assigns a chore to the shared guest account | Filter the picker to `admin`/`user`; 400 server-side |
| Four interaction models across three sections | Picker (dogs) + chips (home/food); no act-as mode |
| `canEdit` change accidentally lets non-admins edit others' slots | Keep the non-admin branch byte-for-byte; add a role-matrix test |
| Assigning presence for someone else is a claim about their intent | Decide §9 Q1 before building food |

## 7. Backend tests

- role matrix: `assigned_user_id` → 200 for admin, **401** for `user`/`guest`/`read-only-user`
- admin assigns another user; response carries `assigned_user_id`
- admin clears an assignment
- assigning a `guest`/`read-only-user` → 400
- both `assign_to_self` and `assigned_user_id` → 400
- `assign_to_self` still works (backward compatibility)
- home chores: admin adds/removes another user's claim; removing never touches a third party
- two users with the same first name remain distinguishable by id

## 8. Delivery sequence

| # | Commit | Contents | Acceptance |
| --- | --- | --- | --- |
| 1 | BE: ids in responses | `assigned_user_id`, `HomeChorePerson` | pytest green; old SPA still works |
| 2 | BE: admin write paths | `assigned_user_id`, `target_user_id`, role + target validation | pytest green; role matrix extended |
| 3 | FE: dog rota picker | `canEdit` role-aware, populated select, replace warning | build green; non-admin behaviour unchanged |
| 4 | FE: home chore chips | claimant chips + admin add/remove | build green |
| 5 | FE/BE: food presence (if Q1 says yes) | — | — |
| 6 | Docs + smoke test | README tables, AGENTS vocabulary, release smoke additions | — |

## 9. Decisions needed

| # | Question | Recommendation |
| --- | --- | --- |
| 1 | Should admins be able to set someone else's **food presence**, or only their **cooking**? | **Cooking only.** Presence is a claim about another adult's plans; cooking is a record of an arrangement. Revisit if it proves annoying |
| 2 | Dog rota: silent replace, or explicit confirm? | **Explicit** — show "currently Alice" and require a second tap |
| 3 | Home chores: can an admin remove another person's claim? | **Yes, with a confirmation.** It is the mirror of adding, and otherwise an admin cannot fix a mistake |
| 4 | Should the person picker exclude `read-only-user` too, or only `guest`? | **Exclude both** — neither can act on a chore, so assigning them is a dead end |
| 5 | Do we want "assigned by X" attribution? | **Not yet.** The 09:00 email already tells people what they are on |
| 6 | Scope: all three sections in one release, or dog rota first? | **Dog rota + home chores together**; food follows Q1 |
