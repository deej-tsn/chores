import { fetchURL } from "@/utils/fetch";

/** A person an admin may assign. Mirrors the backend `User` model. */
export type AssignableUser = {
  id: number;
  first_name: string;
  second_name: string;
  role: string;
};

/**
 * Everyone who can be assigned to a chore or event.
 *
 * `GET /users/` is admin-only, so only call this when `user.role === "admin"`.
 * Deliberately unfiltered: some household members cannot assign for themselves
 * yet, so an admin needs to be able to record work for any of them. The shared
 * guest account therefore appears too — see plan/admin-assign.md §9.0.
 */
export async function fetchAssignableUsers(): Promise<AssignableUser[]> {
  const res = await fetch(fetchURL("/users/"), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return res.json();
}

/** Display label for a person in a picker. */
export function userLabel(person: AssignableUser): string {
  return `${person.first_name} ${person.second_name}`.trim();
}
