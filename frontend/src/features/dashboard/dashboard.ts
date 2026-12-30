import type { Project } from "../../types/workspace";
import { esc } from "../../utils/dom";

/** Someone who looks after projects, by name: people have no accounts here. */
interface Person {
  name: string;
  /** Ids of the projects they are the main owner of, or support. */
  owns: Set<string>;
  supports: Set<string>;
}
interface Slice {
  name: string;
  count: number;
  color: string;
}
/** Owners with a colour of their own in the donut; the rest share one. */
const MAX_NAMED = 6;

/** Those who own or support a project, the one who owns the most first.
    A sponsor hands the work out and does not look after it. */
export function peopleIn(projects: Project[]): Person[] {
  const people = new Map<string, Person>();
  for (const p of projects)
    for (const m of p.members || []) {
      if (m.role === "sponsor") continue;
      const key = m.name.trim().toLowerCase(),
        person = people.get(key) || {
          name: m.name.trim(),
          owns: new Set(),
          supports: new Set(),
        };
      person[m.role === "owner" ? "owns" : "supports"].add(p.id);
      people.set(key, person);
    }
  return [...people.values()].sort(
    (a, b) =>
      b.owns.size - a.owns.size ||
      b.supports.size - a.supports.size ||
      a.name.localeCompare(b.name, "th"),
  );
}
const percent = (count: number, total: number): string =>
  Math.round((count / total) * 100) + "%";

/** Every project counts once, for its main owner, so the parts make a whole. */
function slicesOf(people: Person[], total: number): Slice[] {
  const owners = people.filter((x) => x.owns.size),
    // One left over keeps its name: "others" would take the same room.
    named = owners.length > MAX_NAMED + 1 ? MAX_NAMED : owners.length,
    rest = owners.slice(named),
    sum = (list: Person[]): number => list.reduce((n, x) => n + x.owns.size, 0);
  return [
    ...owners.slice(0, named).map((x, i) => ({
      name: x.name,
      count: x.owns.size,
      color: `share-${i + 1}`,
    })),
    {
      name: `คนอื่นอีก ${rest.length} คน`,
      count: sum(rest),
      color: "share-rest",
    },
    {
      name: "ยังไม่มีผู้รับผิดชอบหลัก",
      count: total - sum(owners),
      color: "share-none",
    },
  ].filter((s) => s.count);
}
function donutHtml(slices: Slice[], total: number): string {
  // Lengths are in percent of the ring; the gap keeps neighbours apart.
  const gap = slices.length > 1 ? 0.6 : 0;
  let start = 0;
  const ring = slices
    .map((s) => {
      const size = (s.count / total) * 100,
        arc = `<circle class="${s.color}" cx="80" cy="80" r="64" pathLength="100" stroke-dasharray="${size - gap} ${100 - size + gap}" stroke-dashoffset="${-start}"><title>${esc(s.name)}: ${s.count} โปรเจกต์ (${percent(s.count, total)})</title></circle>`;
      start += size;
      return arc;
    })
    .join("");
  return `<div class="share"><svg class="donut" viewBox="0 0 160 160" aria-hidden="true"><g transform="rotate(-90 80 80)">${ring}</g><text x="80" y="82">${total}</text><text class="donut-unit" x="80" y="102">โปรเจกต์</text></svg><ul class="share-list">${slices
    .map(
      (s) =>
        `<li><span class="swatch ${s.color}"></span><span class="share-name">${esc(s.name)}</span><span class="share-count">${s.count} โปรเจกต์</span><strong>${percent(s.count, total)}</strong></li>`,
    )
    .join("")}</ul></div>`;
}
const role = (kind: "owner" | "support"): string =>
  `<span class="dot ${kind}"></span><span class="sr-only">${kind === "owner" ? "รับผิดชอบหลัก" : "สนับสนุน"}</span>`;
function matrixHtml(projects: Project[], people: Person[]): string {
  const rows = projects
    .map(
      (p) =>
        `<tr><th scope="row"><button class="textbtn" data-project-detail="${esc(p.id)}">${esc(p.name)}</button>${people.some((x) => x.owns.has(p.id)) ? "" : "<small>ยังไม่มีผู้รับผิดชอบหลัก</small>"}</th>${people
          .map(
            (x) =>
              `<td>${x.owns.has(p.id) ? role("owner") : x.supports.has(p.id) ? role("support") : ""}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");
  return `${people.length ? `<p class="matrix-key"><span><span class="dot owner"></span>รับผิดชอบหลัก</span><span><span class="dot support"></span>สนับสนุน</span></p>` : "<p>กดชื่อโปรเจกต์เพื่อใส่ชื่อคนดูแล</p>"}<div class="matrix-scroll"><table class="matrix"><thead><tr><th scope="col">โปรเจกต์</th>${people.map((x) => `<th scope="col">${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody>${people.length ? `<tfoot><tr><th scope="row">สัดส่วนที่รับผิดชอบหลัก</th>${people.map((x) => `<td>${percent(x.owns.size, projects.length)}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;
}
/** Who looks after which project, and how much of the whole each one holds. */
export function dashboardHtml(projects: Project[]): string {
  if (!projects.length)
    return '<div class="empty"><h2>ยังไม่มีโปรเจกต์ที่กำลังทำ</h2><p>เมื่อเพิ่มโปรเจกต์และใส่ชื่อคนดูแลแล้ว สัดส่วนของแต่ละคนจะขึ้นที่นี่</p></div>';
  const people = peopleIn(projects);
  return `<section class="board-part"><h2>แต่ละคนรับผิดชอบกี่โปรเจกต์</h2>${donutHtml(slicesOf(people, projects.length), projects.length)}</section><section class="board-part"><h2>ใครดูแลโปรเจกต์ไหน</h2>${matrixHtml(projects, people)}</section>`;
}
