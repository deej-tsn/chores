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

### 1.1 Why: this is record correction, not rostering

The motivating case is **cleaning up after people forget** — someone does the job or agrees to it and
never taps the app, so the record is wrong and the stats/rota lie.

That distinction decides most of the design:

| | Rostering (not what this is) | Record correction (what this is) |
| --- | --- | --- |
| Admin's intent | Decide who does what | Capture what already happened / was agreed |
| Risky direction | Over-assigning work to people | Under-recording, so gaps look like nobody's job |
| Right friction | Confirm before committing someone | **Low** — correcting a record should be fast |
| Tone | Command | Tidy-up |

So the emphasis inverts: **adding** a person should be quick and frictionless (you are fixing a
gap), while **removing** someone's recorded contribution stays deliberate (you are erasing a fact).
This is why §3.3's asymmetry matters even more than it first appeared.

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

### 3.4 Food calendar: presence and cooking are both correctable — decided

- "Bob is **cooking**" is a factual record of an arrangement. Admins may set it (`cook_user_id`
  already allows this).
- "Bob is **eating at home**" *would* be a claim about Bob's plans — but under §1.1 that objection
  largely dissolves: the admin is recording that Bob is in for dinner, usually because Bob said so
  out loud and did not tap it.

**Decision: admins may set presence too.** The residual risk is real but small, and it is the same
risk the household already accepts in the group chat. Mitigation is copy, not a permission wall:
the UI should read as *recording* rather than *deciding* (§3.11).

One genuine consequence to keep in view: by the house rule, presence implies contributing to the
cooking. So an admin adding presence for someone is also asserting they will pitch in. Worth a line
in the info panel, not a code change.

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
rota and today's eaters).

§1.1 changes the calculus here. Once admins routinely fill in *other people's* records, "who put
this here?" becomes genuinely useful: without it you cannot tell **"Alice claimed this"** from
**"Dempsey claimed it for Alice"**, which is precisely the distinction the cleanup workflow creates.
Attribution is no longer a nice-to-have — it is the audit trail for the thing being built.

**But it should not ship in this release.** Attribution is the only part of this feature that needs
a schema change, and every other part is additive API fields that need none:

- The goal is an *accurate* record. Attribution tells you *who fixed it* — useful, but not what the
  cleanup workflow is for.
- `create_all` cannot add columns to the three tables that already exist in production, so this
  would be the first real migration since the food calendar shipped — a manual `ALTER TABLE` on the
  live SQLite file, which the release script does not do for you.
- Deferring loses nothing that cannot be reconstructed: existing rows get `NULL`, which honestly
  means "unknown / self-service" for everything recorded so far.
- Same reasoning as `plan/food-calendar.md` §16.3: adoption first, refinements once there is
  evidence they matter.

So: **ship admin-assign with zero migrations; make attribution a separate follow-up** (§8.1).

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

### 3.10 Past is a record, future is a plan

Because the motive is cleaning up after the fact, **retroactive editing is a first-class use case**,
not an edge case. Today the app already allows navigating back (weeks, fortnights, days) — but the
dog rota actively refuses to open someone else's slot, which is exactly the slot an admin needs.

The distinction to surface, lightly:

- **Today and earlier** → the admin is correcting the record. Adding someone is the normal, expected
  action; there is nothing to confirm.
- **Tomorrow and later** → the admin is changing a plan. Still allowed, but the copy should say so,
  and an exclusive slot (dog rota) should confirm the replacement.

This does not need a new field or endpoint — the day/week/period is already in hand. It is a matter
of wording the panel for the date being edited, and of not putting a confirm in the way of a
same-day fix.

### 3.10.1 Tone: recording, not deciding

Given the admin is usually writing down something that already happened, the copy should avoid
imperatives. "Assign to" reads like a command; "Recorded as" or "Who's on this?" reads like
bookkeeping. This matters more than it sounds: if the feature *feels* like an admin handing out
chores, people will resist it being used, and the gaps it exists to close will stay open.

### 3.11 Deploy skew — learned the hard way this week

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
- Presence gains `presence_user_id` (admin only), mirroring `cook_user_id`. A single
  `target_user_id` would be tidier, but the released SPA already sends `cook_user_id`, so the
  existing field stays and the new one is added beside it (§3.11).
- The day card's checklist already renders one row per eater with a tick; for admins this becomes
  the correction surface too, so no new component is needed.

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

```python
class UpdateFoodCalendarRequest(BaseModel):
    day: date
    week: date
    eating_at_home: bool | None = None
    cooking: bool | None = None
    cook_user_id: int | None = None       # keep: already released
    presence_user_id: int | None = None   # new: admin only, targets eating_at_home
```

- `presence_user_id` requires `admin`; `user` sending it → 401.
- The target must already be a valid `admin`/`user`, else 400.
- Setting presence **false** for someone else deletes their row — and therefore their `cooking`
  flag, since cooking lives on that row. Call that out in the UI before it happens (§3.3).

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
- food: admin sets another user's presence; `presence_user_id` → 401 for `user`
- food: clearing another user's presence also clears their cooking flag (documented consequence)
- attribution: `set_by_user_id` is the admin for a correction, the person themselves for self-service

## 8. Delivery sequence

| # | Commit | Contents | Acceptance |
| --- | --- | --- | --- |
| 1 | BE: ids in responses | `assigned_user_id`, `HomeChorePerson` | pytest green; old SPA still works |
| 2 | BE: admin write paths | `assigned_user_id`, `target_user_id`, `presence_user_id`, role + target validation | pytest green; role matrix extended |
| 3 | FE: dog rota picker | `canEdit` role-aware, populated select, replace warning only for future days | build green; non-admin behaviour unchanged |
| 4 | FE: home chore chips | claimant chips + admin add/remove | build green |
| 5 | FE: food correction | presence for others via the existing checklist rows | build green |
| 6 | Docs + smoke test | README tables, AGENTS vocabulary, release smoke additions | — |

**Every commit in this sequence is migration-free.** New request fields, new response fields, and
new UI — no new columns, so `create_all` is irrelevant and nothing touches the live schema. That is
deliberate (§3.7).

### 8.1 Follow-up (separate branch, needs a migration)

`set_by_user_id` on `Timetable`, `HomeChoreClaim` and `FoodCalendarEntry`, displayed only when it
differs from the person the record is about.

> ⚠️ That change **does** need a real migration. Those tables already exist in production, so
> `create_all` will not add the columns and the app will fail with `no such column` on first use.
> Three `ALTER TABLE ... ADD COLUMN` statements against the live SQLite file, with the release
> script's backup taken first — and it must be applied **before** the new image starts, unlike the
> food calendar, which needed nothing. Do not carry the previous release's "it just appears"
> assumption forward.

## 9. Decisions needed

| # | Question | Answer |
| --- | --- | --- |
| 1 | Should admins be able to set someone else's **food presence**, or only their **cooking**? | **Both — answered.** Motive is cleanup, so presence is a record correction (§1.1, §3.4) |
| 2 | Dog rota: silent replace, or explicit confirm? | **Explicit**, but only for future days — a same-day correction should not be blocked (§3.10) |
| 3 | Home chores: can an admin remove another person's claim? | **Yes, with a confirmation.** Otherwise an admin cannot fix a mistake |
| 4 | Should the person picker exclude `read-only-user` too, or only `guest`? | **No filtering at all** — see §9.0 |
| 5 | Do we want "assigned by X" attribution? | **Yes eventually, but not in this release** — §3.7. It is the only part needing a migration, and it is not needed for an accurate record |
| 6 | Scope: all three sections in one release? | **Yes.** They share the id work and the chip idiom; splitting triples the deploy windows for no benefit |

### 9.0 Final calls (owner, 2026-12)

- **No constraints on who may be assigned.** Any `UserDB` row is a valid target, whatever its role.
  Do not filter the picker or reject `guest`/`read-only-user` server-side. This is deliberate: some
  household members cannot yet assign for themselves, so admins will keep doing it for them.
  *Known quirk to revisit:* `guest@example.com` is a single shared account, so assigning to it
  attributes work to "the guest" rather than a person. One-line filter if it ever bites.
- **Attribution dropped for now**, not deferred-with-a-column. `set_by_user_id` is out of scope;
  `plan/` keeps the note only so the migration cost is not rediscovered from scratch.
- **UI polish deferred.** Ship the functional path; refine presentation on request.
- **Accessibility is future work**, and the reason the feature exists at all — several members will
  rely on someone else assigning for them. Do not build UX that assumes every actor is the subject.

### 9.1 Still open

| # | Question | Recommendation |
| --- | --- | --- |
| 7 | Should attribution be visible to everyone, or only admins? | **Only when it differs from the subject** — "Dempsey recorded this for Alice". The common self-service case stays uncluttered |
| 8 | Does a same-day dog-rota correction need any confirm at all? | **No.** Friction on the main use case is self-defeating |
