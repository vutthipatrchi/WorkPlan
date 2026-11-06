import type { Draft, Inbox, Summary } from "./line";
import { esc } from "../../utils/dom";
export type LineMode = "inbox" | "focus";
export type LineItem = { draft: Draft; summary: Summary };
export function pendingLineItems(
  inbox: Inbox,
  savedIds: Set<string>,
): LineItem[] {
  return inbox.summaries
    .filter((s) => s.status === "ready")
    .flatMap((summary) =>
      summary.drafts
        .filter(
          (draft) =>
            draft.state === "pending" && !savedIds.has("line:" + draft.id),
        )
        .map((draft) => ({ draft, summary })),
    );
}
const stamp = (value: string | number) =>
  new Date(value).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" });
export function renderLineInbox(
  inbox: Inbox,
  selectedId: string | null,
  mode: LineMode,
  savedIds: Set<string>,
): string | null {
  const items = pendingLineItems(inbox, savedIds);
  const index = Math.max(
    0,
    items.findIndex((item) => item.draft.id === selectedId),
  );
  const selected = items[index];
  const host = document.getElementById("lineSummaries")!;
  const openKeys = [
    ...host.querySelectorAll<HTMLDetailsElement>(
      "details[open][data-line-detail]",
    ),
  ].map((d) => d.dataset.lineDetail);
  const focus =
    document.activeElement instanceof HTMLButtonElement &&
    host.contains(document.activeElement)
      ? document.activeElement.dataset.selectDraft
      : undefined;
  document.getElementById("linePendingCount")!.textContent =
    "รอตรวจ " + items.length + " งาน";
  document
    .getElementById("lineInboxMode")!
    .setAttribute("aria-pressed", String(mode === "inbox"));
  document
    .getElementById("lineFocusMode")!
    .setAttribute("aria-pressed", String(mode === "focus"));
  const statuses: Record<string, string> = {
    queued: "รอสรุป",
    processing: "กำลังสรุป",
    error: "สรุปไม่สำเร็จ",
    revoked: "ข้อความถูกยกเลิก",
  };
  const activity = inbox.summaries
    .filter((s) => s.status !== "ready")
    .map(
      (s) =>
        `<div class="line-activity"><div><strong>${esc(s.groupName)}</strong><p>${esc(statuses[s.status] || s.status)}${s.error ? " · " + esc(s.error) : ""}</p></div>${s.status === "error" ? `<button data-retry="${esc(s.id)}">ลองสรุปใหม่</button>` : ""}</div>`,
    )
    .join("");
  let content =
    '<div class="line-empty"><h3>' +
    (inbox.summaries.length ? "ไม่มีงานค้างให้ตรวจ" : "ยังไม่มีงานจาก LINE") +
    "</h3><p>" +
    (inbox.summaries.length
      ? "งานที่จัดการแล้วดูได้ในประวัติด้านล่าง เมื่อมีร่างใหม่จะปรากฏที่นี่"
      : "เปิดรับกลุ่มใน “ตั้งค่า LINE” แล้วรอสรุปเวลา " +
        esc(inbox.schedule.time) +
        " น. หรือกด “สรุปตอนนี้” ในกลุ่ม") +
    "</p></div>";
  if (selected) {
    const { draft: d, summary: s } = selected;
    const sources = s.messages.filter((m) => d.messageIds.includes(m.id));
    const detail = `<section class="line-work-detail" aria-label="รายละเอียดงานที่เลือก"><small>${esc(s.groupName)} · ${esc(stamp(s.created))} (เวลาไทย)</small><h2>${esc(d.title)}</h2><p class="line-text">${esc(d.notes || "ไม่มีรายละเอียดเพิ่มเติม")}</p><dl class="line-work-meta"><div><dt>ผู้รับผิดชอบ</dt><dd>${esc(d.owner || "ยังไม่ระบุ")}</dd></div><div><dt>วันครบกำหนดส่ง</dt><dd>${esc(d.dueDate || "ยังไม่ระบุ")}</dd></div></dl>${!d.owner || !d.dueDate ? '<p class="line-missing">ตรวจข้อมูลที่ยังไม่ระบุก่อนเพิ่มลงตาราง</p>' : ""}<details data-line-detail="source:${esc(d.id)}" ${mode === "inbox" ? "open" : ""}><summary>ข้อความอ้างอิง ${sources.length} ข้อความ</summary>${sources.map((m) => `<blockquote class="line-source"><small>ผู้ส่ง ${esc(m.sender || "ไม่ระบุ")} · ${esc(stamp(m.timestamp))}</small><p class="line-text">${esc(m.text)}</p></blockquote>`).join("")}</details><details data-line-detail="summary:${esc(s.id)}"><summary>ดูสรุปบทสนทนา</summary><p class="line-text">${esc(s.answer)}</p></details><div class="line-review-actions"><button class="primary" data-review="${esc(d.id)}">ตรวจและเลือกเวลาทำงาน</button><button data-dismiss="${esc(d.id)}">ข้ามงานนี้</button></div></section>`;
    content =
      mode === "inbox"
        ? `<div class="line-inbox-layout"><nav class="line-work-list" aria-label="งานรอตรวจ">${items.map(({ draft, summary }) => `<button class="line-work-item" data-select-draft="${esc(draft.id)}" aria-pressed="${draft.id === d.id}"><strong>${esc(draft.title)}</strong><small>${esc(summary.groupName)} · ${esc(draft.owner || "ยังไม่ระบุผู้รับผิดชอบ")}</small><span>${draft.dueDate ? "ส่ง " + esc(draft.dueDate) : "ยังไม่ระบุวันส่ง"}</span></button>`).join("")}</nav>${detail}</div>`
        : `<div class="line-focus-layout"><div class="line-focus-progress"><span>งานที่ ${index + 1} จาก ${items.length} งานรอตรวจ</span><div><button data-select-draft="${esc(items[Math.max(0, index - 1)].draft.id)}" ${index === 0 ? "disabled" : ""} aria-label="งานก่อนหน้า">← ก่อนหน้า</button><button data-select-draft="${esc(items[Math.min(items.length - 1, index + 1)].draft.id)}" ${index === items.length - 1 ? "disabled" : ""} aria-label="งานถัดไป">ถัดไป →</button></div></div>${detail}<p class="line-focus-hint">เมื่อเพิ่มหรือข้ามงาน ระบบจะแสดงงานถัดไปให้ตรวจต่อ</p></div>`;
  }
  const history = inbox.summaries
    .filter((s) => s.status === "ready")
    .map((s) => {
      const done = s.drafts.filter(
        (d) => d.state !== "pending" || savedIds.has("line:" + d.id),
      );
      if (!done.length && s.drafts.length) return "";
      return `<section class="line-history-entry"><h3>${esc(s.groupName)}</h3><small>${esc(stamp(s.created))} (เวลาไทย)</small>${done.length ? done.map((d) => `<p>${esc(d.title)} <span>· ${d.state === "accepted" || savedIds.has("line:" + d.id) ? "เพิ่มลงตารางแล้ว" : "ข้ามแล้ว"}</span></p>`).join("") : "<p>สรุปแล้ว ไม่มีงานใหม่ที่ต้องเพิ่มลงตาราง</p>"}<details data-line-detail="history-summary:${esc(s.id)}"><summary>ดูสรุปบทสนทนา</summary><p class="line-text">${esc(s.answer || "ไม่มีข้อความสรุป")}</p></details><details data-line-detail="history-source:${esc(s.id)}"><summary>ข้อความต้นทาง ${s.messages.length} ข้อความ</summary>${s.messages.length ? s.messages.map((m) => `<blockquote class="line-source"><small>ผู้ส่ง ${esc(m.sender || "ไม่ระบุ")} · ${esc(stamp(m.timestamp))}</small><p class="line-text">${esc(m.text)}</p></blockquote>`).join("") : "<p>ไม่มีข้อความต้นทาง</p>"}</details></section>`;
    })
    .join("");
  host.innerHTML =
    activity +
    content +
    (history
      ? `<details class="line-history" data-line-detail="history"><summary>ประวัติงานที่จัดการแล้ว</summary>${history}</details>`
      : "");
  host
    .querySelectorAll<HTMLDetailsElement>("details[data-line-detail]")
    .forEach((d) => {
      if (openKeys.includes(d.dataset.lineDetail)) d.open = true;
    });
  if (focus)
    [...host.querySelectorAll<HTMLButtonElement>("[data-select-draft]")]
      .find((b) => b.dataset.selectDraft === focus)
      ?.focus({ preventScroll: true });
  return selected?.draft.id || null;
}
