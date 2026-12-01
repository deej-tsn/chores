import { fetchURL } from "@/utils/fetch";

/** A person an admin may assign. Mirrors the backend `User` model. */
export type AssignableUser = {
  id: number;
  first_name: string;
  second_name: string;
  role: string;
};

/**
 * Roles that can be assigned work. Mirrors `ASSIGNABLE_ROLES` in the backend.
 *
 * `guest` is a single shared account and `read-only-user` cannot write at all, so
 * recording work against either is a dead end. The API rejects them with a 400;
 * filtering here keeps them out of the picker rather than letting an admin pick a
 * person and be told no.
 */
export const ASSIGNABLE_ROLES = ["admin", "user"];

/**
 * Everyone who can be assigned to a chore or event.
 *
 * `GET /users/` is admin-only, so only call this when `user.role === "admin"`.
 * Unfiltered at the endpoint (it backs user management too), filtered here.
 */
export async function fetchAssignableUsers(): Promise<AssignableUser[]> {
  const res = await fetch(fetchURL("/users/"), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  const users: AssignableUser[] = await res.json();
  return users.filter((person) => ASSIGNABLE_ROLES.includes(person.role));
}

/** Display label for a person in a picker. */
export function userLabel(person: AssignableUser): string {
  return `${person.first_name} ${person.second_name}`.trim();
}
