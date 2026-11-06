import { workspace } from "../../state/workspace";
import { openEditor } from "../planner/planner";
import { showPage } from "../projects/projects-view";
import { esc } from "../../utils/dom";
import {
  defaultSettings,
  inQuietHours,
  taskNotices,
  lineNotices,
  type Notice,
  type LineNoticeSource,
} from "./model";
const KEY = "ba-dayplan-notifications-v1";
const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function initializeNotifications() {
  let settings = { ...defaultSettings };
  let notices: Notice[] = [];
  let summaries: LineNoticeSource[] = [];
  let busy = false;
  let failures = 0;
  let storageHealthy = true;
  let lineLoaded = false;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw && typeof raw === "object") {
      for (const key of ["line", "task", "system", "desktop", "quiet"] as const)
        if (typeof raw.settings?.[key] === "boolean")
          settings[key] = raw.settings[key];
      if ([1, 3, 7].includes(raw.settings?.deadlineLeadDays))
        settings.deadlineLeadDays = raw.settings.deadlineLeadDays;
      for (const key of ["quietStart", "quietEnd"] as const)
        if (/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.settings?.[key]))
          settings[key] = raw.settings[key];
      if (Array.isArray(raw.notices))
        notices = raw.notices
          .filter(
            (n: Notice) =>
              n &&
              typeof n.id === "string" &&
              ["line", "task", "system"].includes(n.kind) &&
              typeof n.title === "string" &&
              typeof n.body === "string" &&
              typeof n.read === "boolean" &&
              typeof n.resolved === "boolean" &&
              Number.isFinite(n.created) &&
              Number.isFinite(n.snoozeUntil) &&
              (n.taskId === undefined || typeof n.taskId === "string"),
          )
          .slice(0, 100);
    }
  } catch {
    storageHealthy = false;
  }
  const dialog = get<HTMLDialogElement>("notificationDialog");
  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ settings, notices }));
      storageHealthy = true;
    } catch {
      storageHealthy = false;
    }
  }
  function enabled(n: Notice) {
    return settings[n.kind];
  }
  function render() {
    const now = Date.now();
    const unread = notices.filter(
      (n) => enabled(n) && !n.read && !n.resolved && n.snoozeUntil <= now,
    ).length;
    get("notificationCount").textContent = String(unread);
    get("notificationCount").hidden = !unread;
    get("notificationBell").setAttribute(
      "aria-label",
      "การแจ้งเตือน " + unread + " รายการที่ยังไม่อ่าน",
    );
    get("notificationStorage").textContent = storageHealthy
      ? ""
      : "บันทึกการแจ้งเตือนในเบราว์เซอร์ไม่สำเร็จ";
    const visible = notices.filter(enabled);
    get("notificationList").innerHTML = visible.length
      ? visible
          .map(
            (n) =>
              `<article class="notification-item ${!n.read && !n.resolved ? "is-unread" : ""}"><div><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p><small>${esc(new Date(n.created).toLocaleString("th-TH"))}${n.resolved ? " · จัดการแล้ว" : n.snoozeUntil > now ? " · เตือนอีกครั้ง " + esc(new Date(n.snoozeUntil).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })) : n.read ? " · อ่านแล้ว" : ""}</small></div><div class="notification-actions">${!n.resolved ? `<button data-notice-open="${esc(n.id)}">${n.kind === "task" ? "เปิดงาน" : n.id === "system:connection" ? "ตรวจการเชื่อมต่อ" : "เปิดงานจาก LINE"}</button><button data-notice-snooze="${esc(n.id)}">เตือนอีก 10 นาที</button>` : ""}${!n.read ? `<button data-notice-read="${esc(n.id)}">อ่านแล้ว</button>` : ""}</div></article>`,
          )
          .join("")
      : '<p class="empty">ยังไม่มีการแจ้งเตือน</p>';
  }
  function openNotice(n: Notice) {
    n.read = true;
    n.snoozeUntil = 0;
    persist();
    render();
    dialog.close();
    if (n.kind === "task") {
      const task = workspace.tasks.find((t) => t.id === n.taskId);
      if (task) {
        showPage("schedule");
        openEditor(task.id);
      }
    } else
      document.querySelector<HTMLButtonElement>('[data-page="line"]')?.click();
  }
  function desktop(n: Notice) {
    if (
      !settings.desktop ||
      !enabled(n) ||
      inQuietHours(settings, new Date()) ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    )
      return;
    try {
      const popup = new Notification(n.title, { body: n.body, tag: n.id });
      popup.onclick = () => {
        window.focus();
        openNotice(n);
        popup.close();
      };
    } catch {
      /* The in-app inbox remains available if desktop notifications are unsupported. */
    }
  }
  function update() {
    const now = Date.now();
    const candidates = [
      ...taskNotices(workspace.tasks, now, settings.deadlineLeadDays),
      ...lineNotices(summaries, new Set(workspace.tasks.map((t) => t.id))),
    ];
    if (failures >= 3)
      candidates.push({
        id: "system:connection",
        kind: "system",
        title: "ติดต่อระบบ LINE ไม่ได้",
        body: "ตรวจว่าเซิร์ฟเวอร์ BA Dayplan ยังเปิดอยู่ ระบบจะลองเชื่อมต่อใหม่อัตโนมัติ",
      });
    const active = new Set(candidates.map((n) => n.id));
    for (const n of notices) {
      if (
        !active.has(n.id) &&
        (n.kind === "task" || lineLoaded || n.id === "system:connection")
      ) {
        n.resolved = true;
        n.snoozeUntil = 0;
        continue;
      }
      if (n.snoozeUntil > 0 && n.snoozeUntil <= now) {
        n.snoozeUntil = 0;
        n.read = false;
        desktop(n);
      }
    }
    for (const candidate of candidates) {
      if (!settings[candidate.kind]) continue;
      const old = notices.find((n) => n.id === candidate.id);
      if (old) {
        old.body = candidate.body;
        old.resolved = false;
        continue;
      }
      const n: Notice = {
        ...candidate,
        read: false,
        created: now,
        snoozeUntil: 0,
        resolved: false,
      };
      notices.unshift(n);
      desktop(n);
    }
    notices = notices.slice(0, 100);
    persist();
    render();
  }
  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch("/api/line", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!Array.isArray(result.summaries)) throw Error();
      summaries = result.summaries;
      lineLoaded = true;
      failures = 0;
    } catch {
      failures++;
    } finally {
      busy = false;
      update();
    }
  }
  const form = get<HTMLFormElement>("notificationSettings");
  for (const key of ["line", "task", "system", "quiet"] as const)
    (form.elements.namedItem(key) as HTMLInputElement).checked = settings[key];
  for (const key of ["deadlineLeadDays", "quietStart", "quietEnd"] as const)
    (form.elements.namedItem(key) as HTMLInputElement).value = String(
      settings[key],
    );
  function desktopLabel() {
    get("notificationDesktop").textContent = settings.desktop
      ? "ปิดแจ้งเตือนเดสก์ท็อป"
      : "เปิดแจ้งเตือนเดสก์ท็อป";
  }
  desktopLabel();
  get("notificationDesktop").onclick = async () => {
    if (settings.desktop) {
      settings.desktop = false;
    } else {
      if (!("Notification" in window)) {
        get("notificationPermission").textContent =
          "เบราว์เซอร์นี้ไม่รองรับ ใช้กระดิ่งในแอปได้ตามปกติ";
        return;
      }
      try {
        settings.desktop =
          (await Notification.requestPermission()) === "granted";
        get("notificationPermission").textContent = settings.desktop
          ? "เปิดแล้ว · ต้องเปิด BA Dayplan ไว้เพื่อรับการแจ้งเตือน"
          : "ยังไม่ได้รับอนุญาต คุณเปลี่ยนสิทธิ์ได้ในการตั้งค่าเว็บไซต์ของเบราว์เซอร์";
      } catch {
        get("notificationPermission").textContent =
          "ขอสิทธิ์ไม่สำเร็จ ใช้กระดิ่งในแอปได้ตามปกติ";
      }
    }
    persist();
    desktopLabel();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    for (const key of ["line", "task", "system", "quiet"] as const)
      settings[key] = (
        form.elements.namedItem(key) as HTMLInputElement
      ).checked;
    settings.deadlineLeadDays = Number(
      (form.elements.namedItem("deadlineLeadDays") as HTMLSelectElement).value,
    );
    for (const key of ["quietStart", "quietEnd"] as const)
      settings[key] = (form.elements.namedItem(key) as HTMLInputElement).value;
    persist();
    update();
    get("notificationPermission").textContent = "บันทึกการตั้งค่าแล้ว";
  };
  get("notificationBell").onclick = () => {
    update();
    dialog.showModal();
    void poll();
  };
  get("notificationClose").onclick = () => dialog.close();
  get("notificationReadAll").onclick = () => {
    notices.forEach((n) => {
      n.read = true;
      n.snoozeUntil = 0;
    });
    persist();
    render();
  };
  get("notificationList").onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    const id =
      b.dataset.noticeOpen || b.dataset.noticeRead || b.dataset.noticeSnooze;
    const n = notices.find((n) => n.id === id);
    if (!n) return;
    if (b.dataset.noticeOpen) openNotice(n);
    else {
      n.read = true;
      n.snoozeUntil = b.dataset.noticeSnooze ? Date.now() + 600000 : 0;
      persist();
      render();
    }
  };
  const lineChanged = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (Array.isArray(detail?.summaries)) {
      summaries = detail.summaries;
      lineLoaded = true;
      failures = 0;
      update();
    }
  };
  window.addEventListener("dayplan:line-updated", lineChanged);
  const wake = () => {
    if (!document.hidden) {
      update();
      void poll();
    }
  };
  document.addEventListener("visibilitychange", wake);
  const timer = window.setInterval(update, 30000);
  const network = window.setInterval(() => void poll(), 60000);
  window.addEventListener(
    "pagehide",
    () => {
      clearInterval(timer);
      clearInterval(network);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("dayplan:line-updated", lineChanged);
    },
    { once: true },
  );
  update();
  void poll();
}
