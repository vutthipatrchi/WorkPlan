import type { Member, MemberRole, Project } from "../../types/workspace";
import { workspace } from "../../state/workspace";
import { MEMBER_ROLE } from "../../types/constants";
import { esc } from "../../utils/dom";
import { drafts } from "./project-log";

const ROLES = Object.keys(MEMBER_ROLE) as MemberRole[];
const sameName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export const isMember = (p: Project, name: string): boolean =>
  (p.members || []).some((m) => sameName(m.name, name));
/** Names in one role, as text: "คุณเอ, คุณบี (ฝ่ายบัญชี)". */
export const membersText = (
  p: Project,
  role: MemberRole,
  withNote = false,
): string =>
  (p.members || [])
    .filter((m) => m.role === role)
    .map((m) => m.name + (withNote && m.note ? ` (${m.note})` : ""))
    .join(", ");
/** Adds or replaces a member. A project has one main owner, so the previous
    one stays on as support. */
export function withMember(p: Project, member: Member): Project {
  const others = (p.members || []).map((m) =>
    m.id !== member.id && m.role === "owner" && member.role === "owner"
      ? { ...m, role: "support" as const }
      : m,
  );
  return {
    ...p,
    members: others.some((m) => m.id === member.id)
      ? others.map((m) => (m.id === member.id ? member : m))
      : [...others, member],
  };
}
/** Everyone named anywhere in the workspace, to pick from instead of retyping. */
export function peopleOptions(): string {
  const names = new Map<string, string>();
  for (const name of [
    ...workspace.projects.flatMap((p) => (p.members || []).map((m) => m.name)),
    ...workspace.followups.map((f) => f.owner),
  ])
    if (name.trim() && !names.has(name.trim().toLowerCase()))
      names.set(name.trim().toLowerCase(), name.trim());
  return [...names.values()]
    .sort((a, b) => a.localeCompare(b, "th"))
    .map((name) => `<option value="${esc(name)}"></option>`)
    .join("");
}
export function membersHtml(p: Project): string {
  const id = esc(p.id),
    members = [...(p.members || [])].sort(
      (a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role),
    );
  return `<section class="members"><h3>ผู้เกี่ยวข้อง</h3>${members
    .map(
      (m) =>
        `<button class="member-row" data-member="${esc(m.id)}"><strong>${esc(m.name)}</strong><span>${esc([MEMBER_ROLE[m.role], m.note].filter(Boolean).join(" · "))}</span></button>`,
    )
    .join(
      "",
    )}<form data-member-add="${id}"><input type="text" maxlength="200" list="peopleOptions" autocomplete="off" data-keep="member:${id}" aria-label="เพิ่มผู้เกี่ยวข้อง" placeholder="+ พิมพ์ชื่อแล้วกด Enter" value="${esc(drafts.get("member:" + p.id) || "")}"><p class="error" role="status"></p></form></section>`;
}
