"""Tests for admin assign-to-others across all three sections.

The motivating case is cleanup: someone does the job and never taps the app, so an
admin records it for them. That makes the admin path the *normal* path for some
households, not an edge case — so it needs the same rigour as the self-service one.

Design points these pin down:
  - the original self-service contract is untouched (either half can deploy first);
  - only admins may act on somebody else;
  - there is no role restriction on the *target*, deliberately.
"""

import datetime

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.utils.auth.password import get_password_hash
from app.utils.database.db import (
    FoodCalendarEntry,
    HomeChoreAssignment,
    Timetable,
    UserDB,
    get_fortnight_start,
    get_last_monday,
)


def create_user(
    session: Session,
    email: str,
    password: str = "password123",
    role: str = "user",
    first_name: str = "Test",
) -> UserDB:
    user = UserDB(
        email=email,
        first_name=first_name,
        second_name="User",
        colour="BLUE",
        hashed_password=get_password_hash(password),
        role=role,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def login(client: TestClient, email: str, password: str = "password123"):
    return client.post("/token", data={"username": email, "password": password})


# ─────────────────────────────────────────────
#        DOG ROTA — admin assigns anyone
# ─────────────────────────────────────────────

def a_slot(session: Session) -> Timetable:
    slot = session.exec(select(Timetable)).first()
    assert slot is not None
    return slot


def assign(client: TestClient, day_id: int, week: datetime.date, **body):
    return client.patch(
        "/chores/dog-walking",
        json={"dayID": day_id, "week": week.isoformat(), **body},
    )


def walker_of(payload: dict, day_id: int) -> dict:
    return next(row for row in payload["timetable"] if row["id"] == day_id)


def test_admin_assigns_another_user_to_a_slot(client: TestClient, session: Session):
    admin = create_user(session, "admin1@example.com", role="admin")
    target = create_user(session, "walked@example.com", role="user", first_name="Alice")
    slot = a_slot(session)

    login(client, admin.email)
    response = assign(client, slot.id, slot.day, assigned_user_id=target.id)

    assert response.status_code == 200
    row = walker_of(response.json(), slot.id)
    assert row["assigned"] == "Alice"
    assert row["assigned_user_id"] == target.id


def test_admin_can_clear_someone_elses_slot(client: TestClient, session: Session):
    admin = create_user(session, "admin2@example.com", role="admin")
    target = create_user(session, "clear-me@example.com", first_name="Alice")
    slot = a_slot(session)
    slot.assigned = target.id
    session.add(slot)
    session.commit()

    login(client, admin.email)
    response = assign(client, slot.id, slot.day, clear_assignment=True)

    assert response.status_code == 200
    row = walker_of(response.json(), slot.id)
    assert row["assigned"] is None
    assert row["assigned_user_id"] is None


@pytest.mark.parametrize("role", ["user", "read-only-user", "guest"])
def test_non_admin_cannot_assign_someone_else(client: TestClient, session: Session, role: str):
    actor = create_user(session, f"{role}-dog@example.com", role=role)
    target = create_user(session, f"{role}-target@example.com", first_name="Alice")
    slot = a_slot(session)

    login(client, actor.email)
    response = assign(client, slot.id, slot.day, assigned_user_id=target.id)

    assert response.status_code == 401


def test_self_service_path_still_works(client: TestClient, session: Session):
    """The released SPA only knows `assign_to_self`; it must keep working."""
    user = create_user(session, "self-service@example.com", role="user")
    slot = a_slot(session)

    login(client, user.email)
    response = assign(client, slot.id, slot.day, assign_to_self=True)

    assert response.status_code == 200
    assert walker_of(response.json(), slot.id)["assigned_user_id"] == user.id


def test_ambiguous_request_is_rejected(client: TestClient, session: Session):
    admin = create_user(session, "ambiguous@example.com", role="admin")
    target = create_user(session, "amb-target@example.com", first_name="Alice")
    slot = a_slot(session)

    login(client, admin.email)
    response = assign(client, slot.id, slot.day, assign_to_self=True, assigned_user_id=target.id)

    assert response.status_code == 400


def test_assigning_a_missing_user_is_404(client: TestClient, session: Session):
    admin = create_user(session, "ghost@example.com", role="admin")
    slot = a_slot(session)

    login(client, admin.email)
    assert assign(client, slot.id, slot.day, assigned_user_id=99999).status_code == 404


@pytest.mark.parametrize("target_role", ["read-only-user", "guest"])
def test_read_only_and_guest_cannot_be_assigned(
    client: TestClient, session: Session, target_role: str
):
    """Only roles that can act on a chore are assignable.

    `guest` is one shared account and `read-only-user` cannot write, so recording
    work against either is a dead end.
    """
    admin = create_user(session, "roles-dog@example.com", role="admin")
    target = create_user(
        session, f"target-{target_role}@example.com", role=target_role, first_name="Guesty"
    )
    slot = a_slot(session)

    login(client, admin.email)
    assert assign(client, slot.id, slot.day, assigned_user_id=target.id).status_code == 400


def test_plain_users_are_still_assignable(client: TestClient, session: Session):
    """The restriction is about read-only roles, not about rank."""
    admin = create_user(session, "roles-ok@example.com", role="admin")
    target = create_user(session, "roles-ok-target@example.com", role="user", first_name="Alice")
    slot = a_slot(session)

    login(client, admin.email)
    response = assign(client, slot.id, slot.day, assigned_user_id=target.id)

    assert response.status_code == 200
    assert walker_of(response.json(), slot.id)["assigned"] == "Alice"


# ─────────────────────────────────────────────
#        HOME CHORES — admin claims for anyone
# ─────────────────────────────────────────────

def a_chore(session: Session) -> HomeChoreAssignment:
    assignment = session.exec(select(HomeChoreAssignment)).first()
    assert assignment is not None
    return assignment


def claim(client: TestClient, assignment_id: int, claimed: bool, period: datetime.date, **body):
    return client.patch(
        "/chores/home",
        json={
            "assignmentID": assignment_id,
            "claimed": claimed,
            "period": period.isoformat(),
            **body,
        },
    )


def chore_of(payload: dict, assignment_id: int) -> dict:
    return next(chore for chore in payload["chores"] if chore["id"] == assignment_id)


def test_claimants_carry_ids(client: TestClient, session: Session):
    user = create_user(session, "ids@example.com", role="user", first_name="Alice")
    assignment = a_chore(session)
    period = get_fortnight_start()

    login(client, user.email)
    response = claim(client, assignment.id, True, period)
    assert response.status_code == 200

    chore = chore_of(response.json(), assignment.id)
    assert chore["claimed_by"] == ["Alice"]          # kept for the released SPA
    assert chore["claimants"] == [{"user_id": user.id, "name": "Alice"}]


def test_admin_claims_a_chore_for_someone_else(client: TestClient, session: Session):
    admin = create_user(session, "admin-home@example.com", role="admin")
    target = create_user(session, "helped@example.com", first_name="Bob")
    assignment = a_chore(session)
    period = get_fortnight_start()

    login(client, admin.email)
    response = claim(client, assignment.id, True, period, target_user_id=target.id)

    assert response.status_code == 200
    chore = chore_of(response.json(), assignment.id)
    assert [p["name"] for p in chore["claimants"]] == ["Bob"]
    # The admin did not claim it for themselves.
    assert chore["claimed_by_me"] is False


def test_admin_removes_someone_elses_claim(client: TestClient, session: Session):
    admin = create_user(session, "admin-remove@example.com", role="admin")
    target = create_user(session, "removed@example.com", first_name="Bob")
    assignment = a_chore(session)
    period = get_fortnight_start()

    login(client, target.email)
    claim(client, assignment.id, True, period)

    login(client, admin.email)
    response = claim(client, assignment.id, False, period, target_user_id=target.id)

    assert response.status_code == 200
    assert chore_of(response.json(), assignment.id)["claimants"] == []


def test_admin_removal_leaves_other_claimants_alone(client: TestClient, session: Session):
    admin = create_user(session, "admin-keep@example.com", role="admin")
    alice = create_user(session, "keep-a@example.com", first_name="Alice")
    bob = create_user(session, "keep-b@example.com", first_name="Bob")
    assignment = a_chore(session)
    period = get_fortnight_start()

    login(client, alice.email)
    claim(client, assignment.id, True, period)
    login(client, bob.email)
    claim(client, assignment.id, True, period)

    login(client, admin.email)
    response = claim(client, assignment.id, False, period, target_user_id=bob.id)

    assert [p["name"] for p in chore_of(response.json(), assignment.id)["claimants"]] == ["Alice"]


@pytest.mark.parametrize("role", ["user", "read-only-user", "guest"])
def test_non_admin_cannot_claim_for_someone_else(client: TestClient, session: Session, role: str):
    actor = create_user(session, f"{role}-home@example.com", role=role)
    target = create_user(session, f"{role}-home-target@example.com", first_name="Bob")
    assignment = a_chore(session)

    login(client, actor.email)
    response = claim(client, assignment.id, True, get_fortnight_start(), target_user_id=target.id)

    assert response.status_code == 401


def test_home_chore_target_must_be_assignable(client: TestClient, session: Session):
    admin = create_user(session, "roles-home@example.com", role="admin")
    ro = create_user(session, "roles-home-ro@example.com", role="read-only-user", first_name="RO")
    assignment = a_chore(session)

    login(client, admin.email)
    response = claim(client, assignment.id, True, get_fortnight_start(), target_user_id=ro.id)

    assert response.status_code == 400


def test_food_presence_target_must_be_assignable(client: TestClient, session: Session):
    admin = create_user(session, "roles-food@example.com", role="admin")
    guesty = create_user(session, "roles-food-guest@example.com", role="guest", first_name="Guesty")

    login(client, admin.email)
    response = food_patch(
        client, datetime.date(2026, 2, 4), eating_at_home=True, presence_user_id=guesty.id
    )

    assert response.status_code == 400


def test_admin_targeting_themselves_is_just_self_service(client: TestClient, session: Session):
    admin = create_user(session, "admin-self@example.com", role="admin", first_name="Boss")
    assignment = a_chore(session)
    period = get_fortnight_start()

    login(client, admin.email)
    response = claim(client, assignment.id, True, period, target_user_id=admin.id)

    assert response.status_code == 200
    chore = chore_of(response.json(), assignment.id)
    assert chore["claimed_by_me"] is True


# ─────────────────────────────────────────────
#        FOOD CALENDAR — admin records presence
# ─────────────────────────────────────────────

def food_patch(client: TestClient, day: datetime.date, **body):
    return client.patch(
        "/chores/food",
        json={"day": day.isoformat(), "week": get_last_monday(day).isoformat(), **body},
    )


def food_day(client: TestClient, day: datetime.date) -> dict:
    response = client.get(f"/chores/food?week={get_last_monday(day).isoformat()}")
    assert response.status_code == 200
    return next(d for d in response.json()["days"] if d["day"] == day.isoformat())


def test_admin_records_presence_for_someone_else(client: TestClient, session: Session):
    admin = create_user(session, "admin-food@example.com", role="admin")
    target = create_user(session, "forgot@example.com", first_name="Alice")
    day = datetime.date(2026, 2, 4)

    login(client, admin.email)
    response = food_patch(client, day, eating_at_home=True, presence_user_id=target.id)

    assert response.status_code == 200
    entry = next(d for d in response.json()["days"] if d["day"] == day.isoformat())
    assert [p["name"] for p in entry["people"]] == ["Alice"]
    # Recorded on Alice's behalf; the admin is not eating at home because of it.
    assert entry["eating_at_home_by_me"] is False


def test_admin_clears_someone_elses_presence_and_cooking(client: TestClient, session: Session):
    admin = create_user(session, "admin-clear-food@example.com", role="admin")
    target = create_user(session, "cook-then-out@example.com", first_name="Alice")
    day = datetime.date(2026, 2, 4)

    login(client, admin.email)
    food_patch(client, day, eating_at_home=True, presence_user_id=target.id)
    food_patch(client, day, cooking=True, cook_user_id=target.id)
    assert food_day(client, day)["people"][0]["cooking"] is True

    # Leaving the day deletes the row, and `cooking` lives on that row.
    food_patch(client, day, eating_at_home=False, presence_user_id=target.id)

    entry = food_day(client, day)
    assert entry["people"] == []
    assert session.exec(
        select(FoodCalendarEntry).where(FoodCalendarEntry.day == day)
    ).all() == []


@pytest.mark.parametrize("role", ["user", "read-only-user", "guest"])
def test_non_admin_cannot_set_someone_elses_presence(
    client: TestClient, session: Session, role: str
):
    actor = create_user(session, f"{role}-food-pres@example.com", role=role)
    target = create_user(session, f"{role}-food-target@example.com", first_name="Alice")

    login(client, actor.email)
    response = food_patch(
        client, datetime.date(2026, 2, 4), eating_at_home=True, presence_user_id=target.id
    )

    assert response.status_code == 401


def test_presence_for_a_missing_user_is_404(client: TestClient, session: Session):
    admin = create_user(session, "admin-ghost-food@example.com", role="admin")

    login(client, admin.email)
    response = food_patch(
        client, datetime.date(2026, 2, 4), eating_at_home=True, presence_user_id=99999
    )

    assert response.status_code == 404


def test_cooking_for_someone_else_still_allowed_for_plain_users(
    client: TestClient, session: Session
):
    """`cook_user_id` predates this work and was never admin-only — keep it that way.

    Ticking who is cooking is a record of an arrangement, not a claim about another
    adult's plans, so widening presence to admins must not narrow this.
    """
    actor = create_user(session, "plain-cook@example.com", role="user")
    target = create_user(session, "cooked-for@example.com", first_name="Alice")
    day = datetime.date(2026, 2, 4)

    # Alice has to be eating that day for the cook tick to be legal.
    admin = create_user(session, "seed-admin@example.com", role="admin")
    login(client, admin.email)
    food_patch(client, day, eating_at_home=True, presence_user_id=target.id)

    login(client, actor.email)
    response = food_patch(client, day, cooking=True, cook_user_id=target.id)

    assert response.status_code == 200
    entry = next(d for d in response.json()["days"] if d["day"] == day.isoformat())
    assert [p["name"] for p in entry["people"] if p["cooking"]] == ["Alice"]


def test_cook_tick_still_rejects_a_non_eater(client: TestClient, session: Session):
    """Cooks are selected from the eaters — that invariant is unchanged."""
    actor = create_user(session, "non-eater-cook@example.com", role="user")
    target = create_user(session, "not-eating@example.com", first_name="Alice")

    login(client, actor.email)
    response = food_patch(
        client, datetime.date(2026, 2, 4), cooking=True, cook_user_id=target.id
    )

    assert response.status_code == 400
