# Plan: Food calendar (daily "I'm eating at home" declarations)

**Status:** implemented on this branch (§13 lists the commits); §12 records the answers given
**Branch:** `feat/food-calendar`
**Date:** 2026-12
**Scope:** `BE/`, `FE/chores/`, docs

---

## 1. Background

The app has two sections today:

| Section | Shape | Cadence |
| --- | --- | --- |
| Dog rota (`Timetable`) | one person per `(day, time)` slot, exclusive | weekly |
| Home chores (`HomeChore*`) | zero or more people per catalogue chore, shared | fortnightly |

The ask is a third section: a **daily** event where a user marks themselves as **eating at home that
day**, so the rest of the household can see it. "Luka chore" cadence (a row per day, visible on a
calendar), home-chore semantics (several people per day, self-claim only).

The practical purpose is meal planning: knowing by mid-afternoon how many people are in for dinner.

## 2. Constraints that drive the design

| Fact | Consequence |
| --- | --- |
| `create_db_and_tables()` runs `SQLModel.metadata.create_all` on every startup | A **new** table appears automatically → no DB deletion, no data loss. |
| Repo has **no migration tool** | Touching an existing table means a manual `ALTER TABLE` on the deployed volume. Strongly avoid. |
| `Timetable` holds real history since `2025-12-08` and feeds `/count` | Do not reshape it. Add beside it, as home chores did. |
| Week maths already exists (`get_last_monday`, `week_dependency`) | This feature needs **zero new date maths** — see §6. |
| `GET /chores/home` is public but personalised via `get_optional_user` | Food calendar reads do the same: public, with `eating_at_home_by_me`. |
| Writes restricted to `role in {admin, user}`, returning **401** not 403 | Match it; `test_auth.py`'s matrix asserts the convention. |
| FE + BE deploy together; SPA is the only API consumer | Route naming is a single-PR decision. |

## 3. Locked decisions

Confirmed or proposed:

| # | Decision | State |
| --- | --- | --- |
| 1 | **Daily**, one row per `(day, user)` | locked by the request |
| 2 | **Several people per day.** Eating at home is not exclusive; a household eats together. | locked |
| 3 | **Self-claim only.** No admin "mark someone else as in". | locked |
| 4 | **No catalogue table.** There is exactly one implicit event — "eating at home" — not a list of varying ones. | locked |
| 5 | **No seeding.** See §7. | locked |
| 6 | **No completion tracking.** Presence only. `/count` stays dog-only. | locked |
| 7 | Reuse the `admin`/`user` write gate and the 401 convention. | locked |
| 8 | **Whole day**, not per meal. | locked |
| 9 | **Week strip**, not a month grid. | locked |

## 4. Data model

One additive table. `UserDB`, `Timetable` and the three `HomeChore*` tables are untouched.

```mermaid
erDiagram
    UserDB ||--o{ FoodCalendarEntry : "declares presence"

    FoodCalendarEntry {
        int id PK
        date day
        int user_id FK
    }
```

```python
class FoodCalendarEntry(SQLModel, table=True):
    """One person declaring they are eating at home on one day."""
    id: int | None = Field(default=None, primary_key=True)
    day: datetime.date = Field(nullable=False, index=True)
    user_id: int = Field(nullable=False, foreign_key="userdb.id")
    __table_args__ = (
        UniqueConstraint("day", "user_id", name="only_single_entry_per_user_per_day"),
    )
```

### 4.1 Why this is not the home-chore model with the names changed

The home-chore design is a **three-table** shape because it has a catalogue that gets *instantiated*
per period: `HomeChore` → `HomeChoreAssignment` → `HomeChoreClaim`. That indirection exists solely so a
chore can be added to the catalogue and appear in future periods without touching claims.

None of that applies here:

- There is **one** event, always the same. A catalogue table with one row is ceremony.
- Nothing is instantiated per period, so there is no `assignment` layer to hang a `PATCH` id off — the
  natural key is `(day, user_id)`, which the unique constraint already provides.
- The dog rota's single nullable `assigned` FK does not fit either: it enforces exactly one person per
  slot, and the whole point here is that several people are in for dinner.

So the correct shape is the *claim* half of the home-chore model, keyed directly by date. **One table,
~6 lines.** This is the smallest correct diff and it needs no migration later unless the semantics
change.

## 5. API contract

All routes mounted under the existing `root_path="/api"`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/chores/food?week=YYYY-MM-DD` | none | The 7 days of the week containing `week` (defaults to this week) |
| `PATCH` | `/chores/food` | `user`\|`admin` | Declare or withdraw the caller's presence for one day |

```json
// GET /chores/food?week=2026-01-05
{
  "weekStart": "2026-01-05",
  "days": [
    { "day": "2026-01-05", "eating_at_home": ["Alice", "Bob"], "eating_at_home_by_me": true },
    { "day": "2026-01-06", "eating_at_home": [], "eating_at_home_by_me": false }
  ]
}
```

```json
// PATCH /chores/food
{ "day": "2026-01-06", "eating_at_home": true, "week": "2026-01-05" }
```

Design notes:

- **Always exactly 7 day objects**, in ascending date order — unlike `GET /chores/home`, whose list
  length follows the catalogue. A day with no rows is a valid, meaningful state ("nobody has said
  they're in"), not a missing one, so the server materialises the empty days rather than the client.
  This keeps the grid trivial to render and the empty case impossible to get wrong.
- `eating_at_home` is an **explicit boolean**, mirroring `PATCH /chores/home`'s `claimed`. Retries are
  safe and two people clicking concurrently cannot clobber each other.
- `week` in the `PATCH` body lets the handler return the refreshed week, so the FE replaces client state
  without refetching — same contract as both existing `PATCH`es.
- `eating_at_home_by_me` is computed **server-side** from the caller's identity. The FE must never infer
  "mine" by comparing first names; names are not unique keys.
- No 404 path is needed for an unknown id (the key is a date, not a row id). A date outside the
  navigable range is simply an empty day.
- Role not in `{user, admin}` → **401**, consistent with both existing write endpoints.

Suggested response models:

```python
class FoodDayPublic(BaseModel):
    day: datetime.date
    eating_at_home: list[str]        # first names, display only
    eating_at_home_by_me: bool       # computed server-side

class FoodCalendarData(BaseModel):
    weekStart: datetime.date
    days: list[FoodDayPublic]
```

## 6. Date maths

**None to write.** Reuse `get_last_monday()` and `week_dependency()` exactly as the dog rota does. This
is the one section of the app that needs no new date logic at all — no anchor constant, no floor
division, no DST trap.

> ⚠️ Do **not** reach for `get_fortnight_start()` / `fortnight_dependency()` here. Food is daily; the
> fortnight anchor is a home-chores-only contract and reusing it would silently group days into periods.

Helpers to add to `BE/app/utils/database/db.py`, next to `get_home_chores_for_period`:

```python
def get_food_entries_for_week(
    session: Session, week_start: datetime.date
) -> dict[datetime.date, list[tuple[int, str]]]:
    """Map each day with entries to [(user_id, first_name)], ordered by first name."""
```

The handler then builds all seven days from that dict, inserting empty lists. Keeping the day-filling in
the handler (not the query) makes the "always 7 days" contract visible in one place.

## 7. Seeding

**There is none, deliberately.**

Both existing sections seed because they have rows that must *exist* before they can be claimed: a
`Timetable` slot, a `HomeChoreAssignment`. The food calendar has no such rows — the claim *is* the row.
An empty day needs no representation.

Consequences worth stating explicitly:

- No `on_startup()` change, so **`tests/test_ready.py`'s patch list is untouched.** (Home chores had to
  add two patches there; food needs zero.)
- No lazy-seed branch in `GET`, so this section cannot reproduce the `add_weeks_dates()` private-engine
  landmine documented in `plan/home-chores.md` §8.1. There is no path that opens its own `Session(engine)`.
- A past week returns empty days rather than invented presence. Same rule as home chores: never backfill.

## 8. Backend tests

New `BE/tests/test_food_calendar.py`:

- `GET` returns exactly 7 days, ascending, starting at the requested week's Monday
- `?week=` mid-week normalises to that week's Monday
- an untouched week returns 7 days with empty `eating_at_home`
- declaring presence adds the caller's first name; `eating_at_home_by_me` is true only for the caller
- two users on the same day → both names, each sees `by_me` for themselves only
- withdraw is idempotent; re-declaring is idempotent
- withdrawing never removes somebody else's entry
- `UNIQUE(day, user_id)` is enforced
- `GET` works unauthenticated (`eating_at_home_by_me` false everywhere)
- 401 for `guest` and `read-only-user` on `PATCH`

Updates to existing tests:

- `test_auth.py` — add `PATCH /chores/food` to the parametrised role matrix, and `GET /chores/food` to
  the unauthenticated-endpoint list.
- `conftest.py` — **no change required** (nothing to seed). Confirm rather than assume.

## 9. Frontend

| File | Change |
| --- | --- |
| `src/pages/FoodCalendar.tsx` | **new** — week nav (±1 week), 7-day grid, per-day join/leave, "N in today" counter |
| `src/components/FoodDayCard.tsx` | **new** — one day: weekday + date, name chips, Join/Leave affordance, role-gated |
| `src/utils/foodCalendar.ts` | **new** — `FoodDayApi`/`FoodCalendarResponse` types, `convertFoodCalendarResponse`, `weekLabel`, `countEatingAtHome` |
| `src/components/Navbar.tsx` | add a third section link |
| `src/main.tsx` | register `/chores/food` inside `ProtectedRoute` |
| `src/utils/dates.ts` | unchanged — `addDays`/`parseISODate`/`formatISODate` already cover it |

Notes:

- Build the 7 days in `foodCalendar.ts` from `addDays()` in `dates.ts`. **Do not** import from
  `timetable.ts`: `plan/home-chores.md` §11 deliberately keeps that module dog-specific, and a food page
  depending on it would make the next split harder.
- `verbatimModuleSyntax` + `noUnusedLocals` are on: new types need `import type`, and a stray import
  fails `npm run build`.
- Keep the double role check: render the button only for `admin`/`user`, and re-check in the handler.
- Reuse the palette (cream `#FFF8F2`, amber `#E59D50`/`#FFB974`, brown `#3A2F2F`/`#6A5F5D`) and the
  `animate-fade-up animate-duration-500` idiom. Model `FoodDayCard` on `HomeChoreCard` — the name-chip
  row and the Join/Leave button are the same problem.
- No `EditPanel`/`EditContext` involvement: claiming is inline, exactly like home chores.
- No new component is needed for the counter if `Summary` already takes `Record<string, number>` — pass
  `countEatingAtHome(days)`.

### 9.1 Layout choice — the main open question

Two options, see §12 Q1:

- **Week strip (recommended for v1).** Seven cells in `grid-cols-1 md:grid-cols-7` (or a horizontal
  scroll on narrow screens), prev/next week arrows. Mirrors `DogChores` and `HomeChores` exactly, reuses
  the same nav chrome, and is the smallest correct diff.
- **Month grid.** A true calendar with 5–6 rows. Better for "what does the shop need to cover", but it
  needs a new month-maths module, a new `GET` range contract (`?from=&to=` rather than `?week=`), and a
  materially larger build. Suggest as a follow-up once the daily contract has proven itself.

## 10. Notifications (optional, separate commit)

`BE/app/utils/notifications/resend.py` already sends a 09:00 daily dog-walker email. Appending one line
— "Eating at home today: Alice, Bob (2)" — is a few lines and is the feature's main payoff. Suggest
committing it separately so the core slice can land and be reviewed on its own.

No new scheduler job and no new env var. If the list is empty, omit the line rather than printing
"nobody".

## 11. Documentation updates (repo definition of done)

- `README.md` — repository map, ERD, API reference table (2 new rows), roles table.
- `BE/README.md` — layout, data model, endpoint table.
- `FE/chores/README.md` — routes table.
- `AGENTS.md` §3 layout — add `FoodCalendarEntry` to the `db.py` line, `foodCalendar.ts` and
  `pages/FoodCalendar.tsx` to the FE lines.
- `AGENTS.md` §4 vocabulary — add **food calendar**, **eating at home**, **presence entry**.
- `AGENTS.md` §6 contracts — add a "Food calendar flow" block mirroring the other two.
- `BE/AGENTS.md` — note that food is daily and uses `week_dependency`, *not* the fortnight helpers.
- `FE/chores/AGENTS.md` — data-flow bullet for the food shape, and the "always 7 days" contract.
- No new env vars, so `BE/.env.example` and `BE/app/config.py` are unchanged.

> On the brief "make sure there is an AGENTS file": **there already is one**, and it is thorough —
> `AGENTS.md` (repo root, 10.9 KB) plus `BE/AGENTS.md` and `FE/chores/AGENTS.md`. The right move is to
> extend those four places above, not to author a new file.

## 12. Open questions — answer these before commit 1

All eight were resolved as recommended.

| # | Question | Answer |
| --- | --- | --- |
| 1 | Week strip or month grid? | **Week strip** for v1; month as a follow-up (§9.1). |
| 2 | Is "no entry" = "eating out", or "unknown"? | **Unknown.** The UI says "Nobody yet", never "out" — people forget to sign up, and showing them as "out" would be a lie. Copy only; the schema does not distinguish. |
| 3 | Whole day, or per meal (lunch/dinner)? | **Whole day.** Confirmed. No `meal` column, so there is no `ALTER TABLE` debt if per-meal is ever wanted. |
| 4 | Does anyone need to see *who is out*? | No — absence is not recorded. Only presence is. |
| 5 | How far forward/back can you navigate? | Unlimited in the UI, like both existing sections. Nothing to seed, so there is no cost. |
| 6 | Nav label: "Food", "Food calendar", or "Meals"? | **"Food"** to match the terse "Dog chores"/"Home chores"; the page heading carries the full name. |
| 7 | Add the daily-email line in this work, or after? | **After**, as its own commit (§10). |
| 8 | Should guests/`read-only-user` see the names? | Yes — read-only visibility is the whole point ("lets everyone know"). Writes stay gated. |

## 13. Delivery sequence

Each commit must leave the tree green: `cd BE && uv run pytest -v`, `cd FE/chores && npm run build`,
`npm run lint` with no new findings.

| # | Commit | Contents | Acceptance |
| --- | --- | --- | --- |
| 1 | BE: food calendar slice | `FoodCalendarEntry`, `get_food_entries_for_week`, `GET`/`PATCH /chores/food`, `test_food_calendar.py`, `test_auth.py` matrix rows | pytest green; no DB deletion required; `test_ready.py` untouched |
| 2 | FE: food calendar page | `foodCalendar.ts`, `FoodCalendar.tsx`, `FoodDayCard.tsx`, route + nav link | `npm run build` green; empty week renders 7 usable cells |
| 3 | BE: daily email line | one line in the 09:00 template + test | pytest green; omitted when the list is empty |
| 4 | Docs | §11 | README tables match reality |

Commits 1–2 are independently deployable in either order (unlike the home-chores sequence, nothing here
renames an existing path). Ship them together anyway so users see the nav link and the API at once.

### 13.1 Outcome

All four landed as planned, plus a fifth commit adding the cook checklist (§16.1). Verification at
the end of the branch: `uv run pytest -v` 98 passed (was 58; +34 food-calendar, +3 email, +3
role-matrix), `uv run ruff check .` unchanged 6-finding baseline, `npm run build` passes,
`npm run lint` clean.

Two deviations worth noting:

1. The UI-side type is `FoodCalendarWeek`, not `FoodCalendar`. `FoodCalendar` is the page component's
   name, and a same-named imported type made the default export resolve as type-only under
   `verbatimModuleSyntax` (TS1485).
2. The `Summary` popover counts **days per person** across the week rather than people per day — the
   useful question over seven days is "how often is Alice in?", and it matches `countClaimants`.

No DB deletion is required: `create_all` adds `foodcalendarentry` on startup. The deployed volume gains
the table automatically on the first boot of the new image.

## 14. Risks

| Risk | Mitigation |
| --- | --- |
| "Always 7 days" drifts into "only days with rows" | Assert `len(days) == 7` in the tests, and fill the empty days in the handler (§6) |
| Someone reuses `fortnight_dependency` for a daily feature | `BE/AGENTS.md` note; tests at week boundaries |
| FE infers "mine" from first names | `eating_at_home_by_me` is server-computed; assert it in a test with two same-first-name users |
| Per-meal granularity wanted later | Settle Q3 before commit 1 — a `meal` column is free now, an `ALTER TABLE` later |
| A third bespoke slice starts to feel like duplication | See §15 — consciously accepted, with reasoning |

## 15. Out of scope / the "Plan B" question

`plan/home-chores.md` §16 names the trigger for a generic `Chore(category, cadence)` + `ChoreSlot`
schema as **"a third chore type"**. This feature is a third section — so that trigger has arguably fired,
and it is worth being explicit that it is being **deferred on purpose**:

- The food calendar is not a chore. It is a **presence declaration**. It has no catalogue, no
  instantiation, no completion, and a many-per-day multiplicity that `Timetable`'s
  `UNIQUE(day, time)` + single `assigned` FK cannot express without becoming a union type.
- Folding it in would force `ChoreSlot` to be both single-owner and multi-owner, and would mean
  reshaping `Timetable` — which holds history back to `2025-12-08`, feeds `/count`, and has no migration
  path.
- The real duplication today is the `PATCH`-returns-the-refreshed-view contract and the Join/Leave
  button, both of which are ~15 lines and already shared in spirit.

So: **three bespoke slices, no generic schema.** Revisit Plan B when a *fourth* section appears, or when
two sections need per-item cadence — not merely because the count reached three.

Also out of scope: admin assign-to-others, presence history/stats, "who is cooking", guests/visitors,
and a shopping-list link from the food calendar to `Grocery shopping`.

## 16. The dinner contract (simple version) — and the deferred end game

The section's real purpose is not "who is at home" but **dinner getting made**. Two
solution criteria were agreed:

1. cooking labour is divided equitably among everyone who is eating;
2. there is either food at dinner time, or sufficient warning that you must source your own.

### 16.1 The simple version (shipped)

**The cook is recorded, the status is derived.** `FoodCalendarEntry.cooking` is a flag on the
eater's own row, so cooks are structurally a *subset* of the eaters — "cooking without eating" is
unrepresentable, not merely discouraged. That single choice collapses the case explosion:

| Eaters | Cooks | Status | Cooked meal | Expectation |
| --- | --- | --- | --- | --- |
| 0 | — | `none` | none happening | everyone on leftovers / takeaway / out |
| >0 | 0 | `undecided` | **not arranged** | people signed up expecting food; nobody is making it |
| 1 | 1 | `solo` | yes | none — do not expect food |
| >1 | == eaters | `everyone` | yes | everyone for themselves |
| >1 | < eaters | `shared` | yes | `n of m` cooking for the group |

**What counts as eating at home.** Strict: a **home-cooked meal only**, meaning food you cook or
food cooked by someone else who is in that day. **Leftovers and ordering in do not count** — someone
on those leaves themselves off the calendar, because nobody needs to cook for them and signing up
would imply otherwise.

That strictness is what makes the warning sound. Because everyone signed up is expecting cooked
food, `undecided` (people in, nobody cooking) is a **genuine** risk rather than a false alarm, and
`none` means no cooked meal is happening at all. The two are still counted and worded separately in
the week banner, because they are different situations:

- `none` days → "N days have no home-cooked meal planned — source your own."
- `undecided` days → "N days have people signed up but nobody cooking — no cooked meal is
  arranged. Sort yourself out unless someone ticks a cook."

> An intermediate draft treated leftovers and ordering in as *counting* as eating at home, and
> softened `undecided` to "no shared meal arranged". That was wrong: it would have fired a red
> warning on a takeaway night while also making "nobody's cooking" ambiguous. The strict
> definition is both simpler and keeps the warning meaningful.

**Escalation when people are in and nobody is cooking.** `undecided` is the only state with no
self-evident resolution, so the house rule is written down in the info panel rather than assumed:

1. **Sort it out early, not at the last minute** — the cook needs time to actually cook, so raise
   it when you notice, not when everyone is already hungry.
2. **If it is not clear who is cooking, ask in the house group chat.** Do not assume someone else
   has it handled.
3. **Be decent about it.** Everyone who signs up contributes, or nobody gets fed. Nudging is fine;
   one person silently doing it every night is not.
4. **If nobody has started by dinner time, assume everyone is sourcing their own food.**

> Point 4 is a **social rule, not an app-enforced one.** The app has no clock and no notion of
> "dinner time", so it cannot flip a day from `undecided` to `no cooked meal` on its own. The
> cutoff remains the deferred item in §16.2 — building it means choosing a time, and deciding
> whether it should push (email/notification) or merely recolour the day.

Every case from "everyone cooking for themselves" all the way to "just one cook" is just a subset
size — there is no case list to maintain. Status is computed by `dinnerStatus()` in
`utils/foodCalendar.ts` and **never stored**, so it cannot drift from the rows.

Criterion 1 is met by participation ("you are in, so you are in for the cooking"), with the
checklist letting the household record who is actually doing it. Criterion 2 is met because
`none` and `undecided` are both **loud**: a per-day status line, a warning-coloured border, a
week-level "N days have no dinner planned or nobody cooking" banner, and a header counter. The
governing rule is:

> **Silence is not an answer.** A day with no sign-ups means no dinner is happening, not
> "probably fine".

That rule is surfaced because a contract nobody knows about is not a contract:

- `components/FoodCalendarInfo.tsx` — a collapsible "How this works" panel above the calendar.
- `components/FoodDayCard.tsx` — the derived status line, the eater checklist with cook ticks, and
  a warning-coloured border when the day is `undecided`.
- `FoodCalendar.tsx` — a week-level at-risk banner and a "nobody cooking" header counter.

`dinnerStatus()` / `dinnerStatusLabel()` in `utils/foodCalendar.ts` are the single source of
truth for those labels.

**Permission note.** Ticking a cook is the one place the app is *not* self-claim-only:
`PATCH /chores/food` accepts `cook_user_id`, so any `user`/`admin` can record that any eater is
cooking. That is deliberate — it is a tracker of what is happening, and in a four-person household
whoever is at the screen should be able to record it. Presence remains self-only.

### 16.2 The end game (deliberately not built yet)

The simple version relies on the household honouring the contract. The full version enforces it:

- ~~A declared cook.~~ **Done in 16.1** (`cooking` flag, cooks a subset of eaters).
- ~~Day states.~~ **Done in 16.1** (`none` / `undecided` / `solo` / `everyone` / `shared`).
- **A cutoff** after which `undecided` escalates from a passive warning into a push. "Sufficient
  warning" is a function of lead time: learning at 17:30 that nobody is cooking is not warning.
  The existing 09:00 daily email is the natural carrier — it should name the at-risk days. Until
  this exists, the fallback ("nobody started by dinner time → everyone sources their own") is
  documented as a human rule in the info panel, not enforced by the app.
- **Auto-assign / rota.** Explicitly *not* wanted: the owner described this as "a tracker, not a
  rota atm".

### 16.3 The next milestone: a fairness window

Stated intent, deliberately not built yet: **"get initial adoption in first."** The idea is a
window algorithm that suggests who should cook based on **who has cooked least for the group so
far** — i.e. minimise `cook_days` over a rolling window (candidates restricted to that day's
eaters), rather than a fixed rotation.

Deliberately deferred because it needs real data to be worth anything: with an empty table every
suggestion is arbitrary, and a fairness prompt shown to a household that has not yet adopted the
tracker is noise. Ship adoption, then measure.

When it is built, the pieces are already in place:

- `cooking` gives exact historical cook counts per person; no schema change needed.
- `countCooking()` in `utils/foodCalendar.ts` already reports cook-days per person over the loaded
  week — the window is the only missing part (a `?window=` parameter, or a rolling 28-day query).
- The suggestion must stay a **suggestion** (a hint on `undecided` days), not an assignment, so it
  does not turn the tracker into the rota the owner rejected.

**Open question for that milestone:** "least so far" needs a denominator to be fair — someone who
eats rarely should not be flagged for cooking rarely. Likely the metric is `cook_days / eat_days`
rather than raw `cook_days`, and that choice should be made explicitly rather than by accident.
