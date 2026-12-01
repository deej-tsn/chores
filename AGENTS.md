# AGENTS.md

Instructions for AI coding agents (and new contributors) working in this repository. Read this first,
then the package-level file for the area you are touching:

- Backend work → [`BE/AGENTS.md`](./BE/AGENTS.md)
- Frontend work → [`FE/chores/AGENTS.md`](./FE/chores/AGENTS.md)
- Human-oriented overview → [`README.md`](./README.md)

---

## 1. What this project is

A household dog-walking rota. React SPA + FastAPI API + SQLite, with Resend email notifications
scheduled in-process. Two packages, no monorepo tooling, no shared type generation.

| Package | Path | Stack | Entry point |
| --- | --- | --- | --- |
| Backend | `BE/` | Python 3.13, FastAPI, SQLModel/SQLite, uv, APScheduler, Resend | `BE/app/main.py` |
| Frontend | `FE/chores/` | React 19, Vite (rolldown), TS strict, Tailwind 4, React Router 7 | `FE/chores/src/main.tsx` |

## 2. Golden rules

1. **Run the checks before claiming done.** Backend: `cd BE && uv run pytest -v`. Frontend:
   `cd FE/chores && npm run build`.
   Frontend lint is **clean** — a new `npm run lint` error is yours. Backend has a 6-finding Ruff
   baseline (see [`README.md` → Known gaps](./README.md#known-gaps)); do not silently bundle those
   fixes into an unrelated change. Never report success on code you did not run.
2. **Never commit secrets.** `BE/.env`, `BE/data/`, `BE/local_cert/`, `FE/chores/local_cert/` are
   gitignored. If you need env shape, edit `.env.example`, not `.env`.
3. **Do not touch generated/vendored paths:** `BE/.venv/`, `**/__pycache__/`, `FE/chores/node_modules/`,
   `FE/chores/dist/`, `FE/chores/package-lock.json` (regenerate, don't hand-edit).
4. **The auth cookie is `Secure; SameSite=None`.** Local development is HTTPS-only; never "fix" a
   local auth problem by relaxing cookie flags or CORS to `*` with credentials.
5. **Backend authorization is authoritative.** Frontend route guards are UX only. Any new
   privileged endpoint must use `Depends(require_admin)` (or an explicit role check) server-side.
   Keep role-list checks in sync with the FE (`["admin", "user"]`) so UI and API agree.
6. **Keep `README.md` API/route tables in sync** whenever you add, remove, or rename an endpoint or page.
7. **Prefer the smallest correct diff.** This is a small app; do not introduce state libraries, ORM
   migration frameworks, or test runners without being asked.
8. **No migrations exist.** A model change means the local `BE/data/database.db` must be recreated.
   Say so explicitly when you change a model.

## 3. Repository layout (annotated)

```
BE/app/main.py                     every route + startup lifecycle; single module by design
BE/app/config.py                   pydantic-settings Settings (cached via lru_cache)
BE/app/utils/database/db.py        SQLModel models (User, UserDB, Timetable, HomeChore,
                                   HomeChoreAssignment, HomeChoreClaim, FoodCalendarEntry), engine,
                                   week + fortnight seeding, query helpers: get_dog_walkers_for_today,
                                   get_food_eaters_for_today, get_email_list, add_weeks_dates,
                                   add_period_assignments, get_fortnight_start,
                                   get_home_chores_for_period, get_food_entries_for_week,
                                   get_last_monday, create_guest_user
BE/app/utils/auth/jwt.py           create_access_token, get_current_user, require_admin
BE/app/utils/auth/password.py      passlib bcrypt hashing
BE/app/utils/notifications/resend.py  APScheduler jobs + HTML email templates
BE/app/utils/stats/stats.py        per-person shift counts since START_DATE (2025-12-08)
BE/tests/conftest.py               in-memory SQLite + fake Settings + dependency overrides
FE/chores/src/main.tsx             providers + route table (single source of truth for routes)
FE/chores/src/context/UserContext.ts   auth state; refetches /user when `token` toggles
FE/chores/src/context/EditContext.ts   which dog-rota cell the edit panel is editing
FE/chores/src/utils/fetch.ts       fetchURL("/path") → `${VITE_API_BASE}/path`
FE/chores/src/utils/timetable.ts   dog-rota types, API→UI transform, Monday/week math
FE/chores/src/utils/homeChores.ts  home-chore types, fortnight anchoring, claimant counts
FE/chores/src/utils/foodCalendar.ts food-calendar types, week labels, per-person day counts
FE/chores/src/utils/dates.ts       calendar-safe date helpers shared by both sections
FE/chores/src/types/user.ts        User / Token / TokenData shapes
deploy/docker-compose.vps.yml      THE production compose file (also at /root/docker-compose-scripts on the VPS)
docker-compose.yml                 local/dev api container — never the production definition
scripts/release.sh                 release: build+push image, rsync FE, redeploy, smoke test
```

## 4. Domain vocabulary

Use these terms consistently in code, tests, and docs:

| Term | Meaning |
| --- | --- |
| **week start** | the Monday of a week; `get_last_monday()` normalises any date to it |
| **slot** | one `Timetable` row = `(day, time)` where `time ∈ {Morning, Evening}` |
| **assigned** | `Timetable.assigned` FK → `userdb.id`; `NULL` = unassigned |
| **dog rota** | the weekly dog-walking section: `Timetable` rows, one walker per slot |
| **fortnight / period** | 14 days anchored to a Monday; `period_start` is its first day |
| **chore catalogue** | `HomeChore` rows (name, description, `active`); never hardcode chore names |
| **assignment** | one `HomeChoreAssignment` = a chore in one fortnight |
| **claim** | one `HomeChoreClaim` = a person owning an assignment; several claims are allowed |
| **roles** | `guest`, `read-only-user` (signup default), `user`, `admin` |
| **assign-to-others** | an admin acting on somebody else's record: `assigned_user_id`, `target_user_id`, `presence_user_id`. Admin-only; the **target must be `admin` or `user`** (`ASSIGNABLE_ROLES`) |
| **guest mode** | shared read-only login, `guest@example.com` / `guestpassword`, toggle `DISABLE_GUEST_MODE` |
| **seeding** | `add_weeks_dates()` for a dog week; `add_period_assignments()` for a chores fortnight; the food calendar has none |
| **food calendar** | the daily section: who is eating at home on which day |
| **eating at home** | a `FoodCalendarEntry` = one person, one day. Absence is *not* recorded, so an empty day means "nobody signed up", never "everybody is out" |
| **cook** | the `cooking` flag on an eater's own row. Cooks are always a *subset* of the eaters — never a separate list |
| **dinner status** | derived from `(eaters, cooks)`: `none` / `undecided` / `solo` / `everyone` / `shared`. Never stored |
| **eating at home** | a **home-cooked meal only** — yours or another eater's. Leftovers and ordering in do **not** count; someone on those leaves themselves off the calendar |
| **undecided** | eaters present but no cook ticked. This is a **real problem**: people signed up expecting a cooked meal and nobody is making it |
| **presence day** | one day object in a food-calendar response; there are always exactly seven |

## 5. Environment & commands

```bash
# Backend
cd BE
uv sync                                  # install from uv.lock (never `pip install`)
uv run pytest -v                         # tests
make run                                 # uvicorn --reload with local TLS
uv run ruff check . && uv run ruff format .

# Frontend
cd FE/chores
npm ci                                   # prefer ci over install for lockfile fidelity
npm run dev                              # vite dev server, https://local.app.com:5173
npm run build                            # tsc -b && vite build  (passes)
npm run lint                             # clean — a new error is yours

# Release (from repo root; needs .deploy.env with HOST/WEB_ROOT/COMPOSE_DIR)
./scripts/release.sh                     # build → push → rsync FE → compose pull/up --wait → smoke test
./scripts/release.sh --dry-run           # print every command, touch nothing
```

Local hostnames: `/etc/hosts` needs `127.0.0.1 local.app.com`. Backend dev API base is
`https://local.app.com:8000` (root_path is stripped locally); production is
`https://chores.dempseypalaciotascon.com/api`.

> **Releases go through `scripts/release.sh` only.** Do not hand-run the steps it encapsulates. It
> exists because three failures are silent otherwise: building arm64 on this Mac for an amd64 VPS,
> running `docker compose up -d` without `pull` (keeps the cached image), and a crash-looping container
> still exiting 0. It also pins `TAG=<git-sha>` so a release can actually be rolled back.

> **Always use `https://local.app.com:5173`, never `https://localhost:5173`.** Both resolve, but the
> backend's CORS allow-list and the `local_cert/` TLS certs are issued for `local.app.com` only. The
> browser sends the *origin string* verbatim, so `localhost` is a different origin and gets
> `No 'Access-Control-Allow-Origin' header is present`. When a CORS error appears, fix the URL you
> opened — do **not** add `localhost` variants to `origins` in `BE/app/main.py`.

## 6. Cross-cutting contracts

**Auth flow**
1. `POST /token` (form-encoded `username`/`password`) → sets `access_token` cookie.
2. SPA never reads the token; it calls `GET /user` and gets JWT claims (`sub`, `first_name`,
   `second_name`, `colour`, `role`, `iat`, `exp`).
3. `get_current_user` re-validates that the email still exists in `UserDB` on every request.
4. `POST /logout` clears the cookie; the frontend sets `user = undefined` and navigates to `/login`.

**Dog rota flow**
1. `GET /chores/dog-walking?week=YYYY-MM-DD` → `{ weekStart, timetable: [{id, day, time, assigned}] }`
   (`assigned` is the user's **first name** or `null`).
2. `convertDataToTimeTableType()` in the SPA pivots that flat list into
   `{ Monday: { Morning: Day, Evening: Day }, ... }`.
3. Editing a cell opens `EditPanel`, which sends `PATCH /chores/dog-walking` and uses the response as
   the new client state — no refetch needed.

**Home chores flow**
1. `GET /chores/home?period=YYYY-MM-DD` → `{ periodStart, chores: [{id, chore, description,
   claimed_by, claimed_by_me}] }`; `period` is normalised to the fortnight's Monday.
2. `HomeChores.tsx` claims inline (no modal) with `PATCH /chores/home`
   `{ assignmentID, claimed, period }`. `claimed` is explicit, so the call is idempotent and can never
   remove someone else's claim.
3. Chores can be shared, so joining an already-claimed chore is the normal case — do **not** reuse
   `MergedDayCell`'s "only if empty or mine" rule here.

**Food calendar flow**
1. `GET /chores/food?week=YYYY-MM-DD` → `{ weekStart, days: [{day, people: [{user_id, name, cooking}],
   eating_at_home_by_me, cooking_by_me}] }`, normalised to the week's Monday. Unlike the home-chore
   list, the response is **always exactly seven days**: an empty day is a meaningful state, not a
   missing row, so the server fills the gaps.
2. `PATCH /chores/food` carries two distinct operations because they share a response:
   `eating_at_home` is about **the caller** (a claim); `cooking` + `cook_user_id` is a record about
   **an eater that day**, defaulting to the caller. Any `user`/`admin` may tick any eater — this is a
   tracker, not a rota. Supplying neither field is 400; ticking a non-eater is 400.
3. Several people per day is the normal case — do **not** reuse `MergedDayCell`'s "only if empty or
   mine" rule.
4. **Dinner status is derived, never stored** (`dinnerStatus()` in `utils/foodCalendar.ts`):
   `0 eaters` → none; `eaters > 0, 0 cooks` → **undecided** (the dangerous one); `1 eater` → solo;
   `cooks == eaters` → everyone; else shared. Because cooks are a subset of eaters, the whole range
   from "everyone for themselves" to "one cook" needs no case enumeration.
5. This section has **no seeding and no catalogue**. The claim *is* the row, keyed `UNIQUE(day,
   user_id)`. It is daily, so it uses `week_dependency()` — never the fortnight helpers.

**Admin assignment flow (cleanup, not rostering)**
1. Motive is fixing the record after someone did the job and never tapped. That makes the admin path
   the *normal* path for some households — see [`plan/admin-assign.md`](./plan/admin-assign.md).
2. Each section takes an optional id for "somebody else": `assigned_user_id` (dog rota, plus
   `clear_assignment` because `None` cannot distinguish "absent" from "clear"), `target_user_id`
   (home chores), `presence_user_id` (food). All admin-only → **401** otherwise.
3. The original self-service fields (`assign_to_self`, no target, `cook_user_id`) stay untouched, so
   either half can deploy first. Supplying both dog-rota fields is a **400**, not a precedence rule.
4. **The target must be `admin` or `user`** (`ASSIGNABLE_ROLES` in `main.py`, mirrored in
   `utils/users.ts`). `guest` is one shared account and `read-only-user` cannot write, so recording
   work against either is a dead end — the API returns **400**. This is a role rule, not a rank rule:
   a plain `user` is still assignable, because some members cannot assign for themselves yet.
5. Response fields are additive (`assigned_user_id`, `claimants`) because the release publishes the
   SPA *before* recreating the API. Read them defensively in the FE.

**Wire-format asymmetry to respect:** the API returns snake_case dicts for users/stats/chores but
`weekStart`/`periodStart` camelCase, and signup accepts `surename` (sic) as the payload field name for
surname.
Do not "clean these up" in isolation; a rename is a breaking API + frontend change.

## 7. Definition of done

- [ ] Tests/checks pass (see rule 1) and no *new* lint errors were introduced.
- [ ] New endpoints: implemented, permission-checked, covered by `BE/tests/`, and added to both
      `README.md` and `BE/README.md` API tables.
- [ ] New pages/routes: registered in `main.tsx`, guarded appropriately, listed in both READMEs.
- [ ] New env var: added to `BE/app/config.py` **and** `.env.example` **and** the README tables.
- [ ] No secrets, no debug `print`/`console.log` left behind.
- [ ] If you changed a model, the "delete the SQLite file" consequence is called out in your summary.

## 8. Where things go

| You are adding... | Put it in |
| --- | --- |
| a route | `BE/app/main.py` (import helpers rather than inlining queries) |
| a reusable DB/domain query | `BE/app/utils/database/db.py` |
| email/scheduling logic | `BE/app/utils/notifications/resend.py` |
| a settings/env knob | `BE/app/config.py` + `BE/.env.example` |
| a page | `FE/chores/src/pages/*.tsx` + register in `main.tsx` |
| a shared component | `FE/chores/src/components/*.tsx` (shadcn primitives stay in `components/ui/`) |
| app-wide state | `FE/chores/src/context/*` (one context per concern) |
| API↔UI type mapping | `FE/chores/src/utils/timetable.ts` (dogs), `utils/homeChores.ts` (home chores) / `src/types/` |
| date arithmetic | `FE/chores/src/utils/dates.ts` — never hand-roll day maths in a component |
