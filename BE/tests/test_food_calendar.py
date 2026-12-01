"""Tests for the daily food calendar ("I'm eating at home" declarations).

Covers the always-seven-days contract, week normalisation, the declare/withdraw
contract, several people per day, the role matrix, and the unique constraint.
"""

import datetime

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.utils.auth.password import get_password_hash
from app.utils.database.db import FoodCalendarEntry, UserDB, get_last_monday

TEST_ROLES = ["read-only-user", "user", "admin", "guest"]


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


def week_of(day: datetime.date) -> datetime.date:
    return get_last_monday(day)


def day_payload(client: TestClient, day: datetime.date) -> dict:
    """GET the week containing `day` and return that day's entry."""
    response = client.get(f"/chores/food?week={week_of(day).isoformat()}")
    assert response.status_code == 200
    return next(d for d in response.json()["days"] if d["day"] == day.isoformat())


def declare(client: TestClient, day: datetime.date, eating_at_home: bool):
    return client.patch(
        "/chores/food",
        json={
            "day": day.isoformat(),
            "eating_at_home": eating_at_home,
            "week": week_of(day).isoformat(),
        },
    )


# ─────────────────────────────────────────────
#               THE SEVEN-DAY CONTRACT
# ─────────────────────────────────────────────

def test_get_returns_exactly_seven_days_from_monday(client: TestClient):
    response = client.get("/chores/food?week=2026-01-07")  # a Wednesday
    assert response.status_code == 200
    payload = response.json()

    # A mid-week request normalises to that week's Monday.
    assert payload["weekStart"] == "2026-01-05"
    assert len(payload["days"]) == 7
    assert [d["day"] for d in payload["days"]] == [
        f"2026-01-{day:02d}" for day in range(5, 12)
    ]


def test_untouched_week_returns_seven_empty_days(client: TestClient):
    """An empty day is a valid state, not a missing one — never a shorter list."""
    response = client.get("/chores/food?week=2026-03-02")
    assert response.status_code == 200
    days = response.json()["days"]

    assert len(days) == 7
    for entry in days:
        assert entry["eating_at_home"] == []
        assert entry["eating_at_home_by_me"] is False


def test_default_week_is_the_current_one(client: TestClient):
    response = client.get("/chores/food")
    assert response.status_code == 200
    assert response.json()["weekStart"] == get_last_monday(datetime.date.today()).isoformat()


def test_get_works_unauthenticated(client: TestClient, session: Session):
    user = create_user(session, "anon-view@example.com", first_name="Alice")
    day = datetime.date(2026, 2, 4)
    session.add(FoodCalendarEntry(day=day, user_id=user.id))
    session.commit()

    response = client.get(f"/chores/food?week={week_of(day).isoformat()}")
    assert response.status_code == 200

    entry = next(d for d in response.json()["days"] if d["day"] == day.isoformat())
    # Names are public; "is this mine" is meaningless for an anonymous caller.
    assert entry["eating_at_home"] == ["Alice"]
    assert entry["eating_at_home_by_me"] is False


# ─────────────────────────────────────────────
#               DECLARE / WITHDRAW
# ─────────────────────────────────────────────

def test_declaring_presence_adds_the_callers_first_name(client: TestClient, session: Session):
    user = create_user(session, "alice@example.com", first_name="Alice")
    login(client, user.email)
    day = datetime.date(2026, 2, 4)

    response = declare(client, day, True)
    assert response.status_code == 200

    entry = next(d for d in response.json()["days"] if d["day"] == day.isoformat())
    assert entry["eating_at_home"] == ["Alice"]
    assert entry["eating_at_home_by_me"] is True


def test_declaring_is_idempotent(client: TestClient, session: Session):
    user = create_user(session, "idem@example.com", first_name="Alice")
    login(client, user.email)
    day = datetime.date(2026, 2, 4)

    declare(client, day, True)
    declare(client, day, True)

    assert day_payload(client, day)["eating_at_home"] == ["Alice"]
    assert len(session.exec(select(FoodCalendarEntry)).all()) == 1


def test_withdrawing_is_idempotent(client: TestClient, session: Session):
    user = create_user(session, "withdraw@example.com", first_name="Alice")
    login(client, user.email)
    day = datetime.date(2026, 2, 4)

    declare(client, day, True)
    assert declare(client, day, False).status_code == 200
    # Withdrawing again is a no-op, not an error.
    assert declare(client, day, False).status_code == 200

    assert day_payload(client, day)["eating_at_home"] == []
    assert session.exec(select(FoodCalendarEntry)).all() == []


def test_two_people_on_the_same_day_are_both_listed(client: TestClient, session: Session):
    alice = create_user(session, "a@example.com", first_name="Alice")
    bob = create_user(session, "b@example.com", first_name="Bob")
    day = datetime.date(2026, 2, 4)

    login(client, alice.email)
    declare(client, day, True)
    login(client, bob.email)
    declare(client, day, True)

    entry = day_payload(client, day)
    assert entry["eating_at_home"] == ["Alice", "Bob"]
    # "Mine" is per-caller, not per-day.
    assert entry["eating_at_home_by_me"] is True

    login(client, alice.email)
    assert day_payload(client, day)["eating_at_home_by_me"] is True


def test_withdrawing_never_removes_someone_elses_declaration(
    client: TestClient, session: Session
):
    alice = create_user(session, "a@example.com", first_name="Alice")
    bob = create_user(session, "b@example.com", first_name="Bob")
    day = datetime.date(2026, 2, 4)

    login(client, alice.email)
    declare(client, day, True)
    login(client, bob.email)
    declare(client, day, True)

    # Bob leaves; Alice stays.
    declare(client, day, False)
    assert day_payload(client, day)["eating_at_home"] == ["Alice"]


def test_by_me_is_false_for_other_peoples_days(client: TestClient, session: Session):
    alice = create_user(session, "a@example.com", first_name="Alice")
    bob = create_user(session, "b@example.com", first_name="Bob")
    day = datetime.date(2026, 2, 4)

    login(client, alice.email)
    declare(client, day, True)
    login(client, bob.email)

    entry = day_payload(client, day)
    assert entry["eating_at_home"] == ["Alice"]
    assert entry["eating_at_home_by_me"] is False


def test_same_first_name_users_are_distinguished_by_me(
    client: TestClient, session: Session
):
    """The FE must never infer "mine" from a name — names are not unique keys."""
    one = create_user(session, "one@example.com", first_name="Sam")
    two = create_user(session, "two@example.com", first_name="Sam")
    day = datetime.date(2026, 2, 4)

    login(client, one.email)
    declare(client, day, True)

    # The Sam who declared sees themselves as the owner...
    assert day_payload(client, day)["eating_at_home_by_me"] is True

    # ...but the *other* Sam, who is listed by name and did not declare, must not.
    # This is exactly why the FE may not compare first names.
    login(client, two.email)
    entry = day_payload(client, day)
    assert entry["eating_at_home"] == ["Sam"]
    assert entry["eating_at_home_by_me"] is False


def test_patch_returns_the_refreshed_week(client: TestClient, session: Session):
    user = create_user(session, "refresh@example.com", first_name="Alice")
    login(client, user.email)
    day = datetime.date(2026, 2, 4)

    payload = declare(client, day, True).json()
    assert payload["weekStart"] == week_of(day).isoformat()
    assert len(payload["days"]) == 7


# ─────────────────────────────────────────────
#               PERSISTENCE
# ─────────────────────────────────────────────

def test_unique_entry_per_user_per_day_is_enforced(session: Session):
    from sqlalchemy.exc import IntegrityError

    user = create_user(session, "unique@example.com")
    day = datetime.date(2026, 2, 4)
    session.add(FoodCalendarEntry(day=day, user_id=user.id))
    session.commit()

    session.add(FoodCalendarEntry(day=day, user_id=user.id))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_the_same_person_can_declare_different_days(client: TestClient, session: Session):
    user = create_user(session, "multi@example.com", first_name="Alice")
    login(client, user.email)

    first = datetime.date(2026, 2, 4)
    second = datetime.date(2026, 2, 5)
    declare(client, first, True)
    declare(client, second, True)

    assert day_payload(client, first)["eating_at_home"] == ["Alice"]
    assert day_payload(client, second)["eating_at_home"] == ["Alice"]
    assert len(session.exec(select(FoodCalendarEntry)).all()) == 2


# ─────────────────────────────────────────────
#               ROLE MATRIX
# ─────────────────────────────────────────────

@pytest.mark.parametrize("role", TEST_ROLES)
def test_patch_food_calendar_requires_user_or_admin(
    client: TestClient, session: Session, role: str
):
    user = create_user(session, f"{role}-food@example.com", role=role)
    login(client, user.email)

    response = declare(client, datetime.date(2026, 2, 4), True)
    if role in ["user", "admin"]:
        assert response.status_code == 200
    else:
        assert response.status_code == 401


def test_unauthenticated_cannot_patch_food_calendar(client: TestClient):
    response = client.patch(
        "/chores/food",
        json={"day": "2026-02-04", "eating_at_home": True, "week": "2026-02-02"},
    )
    assert response.status_code == 401


def test_read_only_roles_can_still_read(client: TestClient, session: Session):
    """Visibility is the whole point: everyone sees who is eating at home."""
    user = create_user(session, "ro@example.com", role="read-only-user")
    login(client, user.email)

    response = client.get("/chores/food")
    assert response.status_code == 200
    assert len(response.json()["days"]) == 7
