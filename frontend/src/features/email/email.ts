import { workspace, workspaceUI, save } from "../../state/workspace";
import { $, esc, eventElement } from "../../utils/dom";
import { parseDate, monday, validISODate } from "../../utils/date";
import { CATS } from "../../types/constants";

import { toast } from "../../components/toast";
import type {
  Task,
  EmailSource,
  EmailDraft,
  Category,
} from "../../types/workspace";
import { render } from "../planner/planner-view";
function emailCategory(text: string): Category {
  if (/\bUAT\b|ทดสอบ|test scenario/i.test(text)) return "uat";
  if (/ประชุม|สัมภาษณ์|นัด|meeting|interview|kick.?off/i.test(text))
    return "meeting";
  if (/วิเคราะห์|ออกแบบ|as.is|to.be|process|analysis|design/i.test(text))
    return "analysis";
  if (/เอกสาร|สรุป|user stor|document|รายงาน|สเปก/i.test(text))
    return "document";
  if (/requirement|ความต้องการ/i.test(text)) return "requirement";
  return "other";
}
function explicitDueDate(text: string) {
  const match = text.match(
    /(?:ส่ง|ภายใน|กำหนด|deadline|due(?:\s+date)?|by)\s*[:：]?\s*(\d{4}-\d{2}-\d{2})(?!\d)/i,
  );
  return match && validISODate(match[1]) ? match[1] : "";
}
function emailSuggestions(body: string, subject: string): EmailDraft[] {
  const current = body
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/^\s*(>|On .+wrote:|เมื่อ .+เขียนว่า|[-_]{3,}|From:|Sent:|To:|Subject:|จาก:|ถึง:|เรื่อง:|หัวข้อ:)/i.test(
          line,
        ),
    );
  const numbered = current.filter((line) =>
    /^\s*(?:[-*•]|\d+[.)]|[ก-ฮ][.)])\s+/.test(line),
  );
  let candidates = numbered.length
    ? numbered
    : current.filter((line) =>
        /(?:รบกวน|กรุณา|ช่วย|โปรด|please|action item|please review|kindly)/i.test(
          line,
        ),
      );
  if (!candidates.length)
    candidates = [
      subject.trim() ||
        current.find(
          (line) =>
            line.trim() &&
            !/^(สวัสดี|เรียน|dear |hi |hello |ขอบคุณ|regards|best regards)/i.test(
              line.trim(),
            ),
        ) ||
        "ติดตามงานจากอีเมล",
    ];
  const titles = [
    ...new Set(
      candidates
        .map((line) =>
          line
            .trim()
            .replace(/^(?:[-*•]|\d+[.)]|[ก-ฮ][.)])\s+/, "")
            .replace(/^(?:รบกวน|กรุณา|โปรด|please|kindly)\s*/i, "")
            .trim(),
        )
        .filter(Boolean),
    ),
  ];
  return titles.slice(0, 20).map((title) => ({
    title: title.slice(0, 150),
    category: emailCategory(title),
    dueDate: explicitDueDate(title),
    date: "",
    start: "09:00",
    end: "10:00",
    selected: true,
  }));
}
export function initializeEmail(): void {
  let drafts: EmailDraft[] = [],
    source: EmailSource | null = null;
  const dialog = $("#emailDialog");
  const message = (text: string) => {
    $("#emailMessage").textContent = text;
  };
  $("#fromEmail").onclick = () => dialog.showModal();
  $("#closeEmail").onclick = () => dialog.close();
$("#emailExample").onclick = () => {
    if (
      $("#emailBody").value &&
      !confirm("แทนที่ข้อความที่วางไว้ด้วยอีเมลตัวอย่าง?")
    )
      return;
    $("#emailSubject").value = "Review Requirement ระบบสั่งซื้อ";
    $("#emailSender").value = "ฝ่ายธุรกิจ";
    $("#emailProject").value = "ระบบสั่งซื้อ";
    $("#emailUrl").value = "";
    $("#emailBody").value =
      "สวัสดีครับ\nรบกวนดำเนินการดังนี้\n1. ตรวจ Requirement เรื่องการอนุมัติคำสั่งซื้อ\n2. นัดประชุมกับทีม Developer\n3. เตรียม UAT สำหรับขั้นตอนอนุมัติ\nขอบคุณครับ";
    invalidate();
  };
  function invalidate() {
    drafts = [];
    source = null;
    $("#draftArea").hidden = true;
    message("");
  }
  $("#emailInputForm").addEventListener("input", invalidate);
  function renderDrafts() {
    $("#draftArea").hidden = false;
    $("#draftCount").textContent = "ร่างงาน " + drafts.length + " รายการ";
    $("#drafts").innerHTML = drafts
      .map(
        (d, i) =>
          `<section class="email-draft" data-draft="${i}"><div class="draft-top"><input type="checkbox" data-field="selected" aria-label="เลือกงานที่ ${i + 1}" ${d.selected ? "checked" : ""}><strong>งานที่ ${i + 1}</strong><button type="button" data-remove="${i}" aria-label="ลบร่างงานที่ ${i + 1}">×</button></div><label>ชื่องาน *<input data-field="title" maxlength="150" value="${esc(d.title)}"></label><div class="twocol"><label>ประเภทงาน<select data-field="category">${Object.entries(
            CATS,
          )
            .map(
              ([k, c]) =>
                `<option value="${k}" ${k === d.category ? "selected" : ""}>${c.label}</option>`,
            )
            .join(
              "",
            )}</select></label><label>วันครบกำหนดส่ง<input data-field="dueDate" type="date" value="${esc(d.dueDate)}"></label></div><label>วันที่จะลงมือทำ *<input data-field="date" type="date" value="${esc(d.date)}"></label><div class="twocol"><label>เวลาเริ่ม *<input data-field="start" type="time" value="${esc(d.start)}"></label><label>เวลาสิ้นสุด *<input data-field="end" type="time" value="${esc(d.end)}"></label></div></section>`,
      )
      .join("");
    $("#saveEmailDrafts").disabled = drafts.length === 0;
  }
  $("#emailInputForm").onsubmit = (e) => {
    e.preventDefault();
    const body = $("#emailBody").value.trim();
    if (!body) return;
    const url = $("#emailUrl").value.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      toast("ลิงก์อีเมลต้องขึ้นต้นด้วย https:// หรือ http://");
      return;
    }
    source = {
      subject: $("#emailSubject").value.trim(),
      sender: $("#emailSender").value.trim(),
      body,
      url,
    };
    drafts = emailSuggestions(body, source!.subject);
    renderDrafts();
    const duplicate = workspace.tasks.some(
      (t) =>
        t.emailSource &&
        t.emailSource.body === body &&
        t.emailSource.subject === source!.subject,
    );
    message(
      duplicate
        ? "พบงานจากอีเมลข้อความเดียวกันในตารางแล้ว กรุณาตรวจงานเดิมก่อนสร้างซ้ำ"
        : "นี่เป็นข้อเสนอจากรายการในข้อความ กรุณาตรวจว่าครบและถูกต้องก่อนบันทึก วันที่รูปแบบอื่นให้เลือกเอง",
    );
    $("#draftArea").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  $("#addEmailDraft").onclick = () => {
    if (drafts.length >= 20) {
      message("รองรับครั้งละไม่เกิน 20 งาน");
      return;
    }
    drafts.push({
      title: "",
      category: "other",
      dueDate: "",
      date: "",
      start: "09:00",
      end: "10:00",
      selected: true,
    });
    renderDrafts();
  };
  $("#drafts").addEventListener("input", (e) => {
    const target = eventElement(e);
    if (!(
      target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ))
      return;
    const card = target.closest<HTMLElement>("[data-draft]");
    const key = target.dataset.field;
    if (!card || !key) return;
    const draft = drafts[Number(card.dataset.draft)];
    if (!draft) return;
    if (key === "selected" && target instanceof HTMLInputElement)
      draft.selected = target.checked;
    else if (key === "category" && Object.hasOwn(CATS, target.value))
      draft.category = target.value as Category;
    else if (
      key === "title" ||
      key === "dueDate" ||
      key === "date" ||
      key === "start" ||
      key === "end"
    )
      draft[key] = target.value;
  });
  $("#drafts").onclick = (e) => {
    const b = eventElement(e).closest<HTMLElement>("[data-remove]");
    if (b) {
      drafts.splice(Number(b.dataset.remove), 1);
      renderDrafts();
    }
  };
  $("#saveEmailDrafts").onclick = () => {
    message("");
    const chosen = drafts
      .map((d, i) => ({ ...d, index: i + 1 }))
      .filter((d) => d.selected);
    if (!source || !chosen.length) {
      message("เลือกอย่างน้อย 1 งานก่อนบันทึก");
      return;
    }
    for (const d of chosen) {
      if (
        !d.title.trim() ||
        !validISODate(d.date) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.start) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.end) ||
        d.end <= d.start ||
        (d.dueDate && !validISODate(d.dueDate))
      ) {
        message(
          "ตรวจงานที่ " +
            d.index +
            ": ระบุชื่องาน วันที่ทำ และช่วงเวลาให้ถูกต้อง",
        );
        return;
      }
    }
    if (
      chosen.some((d) => d.dueDate && d.date > d.dueDate) &&
      !confirm("มีงานที่วางเวลาทำหลังวันครบกำหนดส่ง ต้องการบันทึกต่อหรือไม่?")
    )
      return;
    const repeated = workspace.tasks.some(
      (t) =>
        t.emailSource &&
        t.emailSource.body === source!.body &&
        t.emailSource.subject === source!.subject,
    );
    if (
      repeated &&
      !confirm(
        "มีงานจากอีเมลนี้อยู่แล้ว ต้องการสร้างงานเพิ่มจากอีเมลเดิมหรือไม่?",
      )
    )
      return;
    const additions: Task[] = chosen.map((d) => ({
      id: crypto.randomUUID(),
      title: d.title.trim(),
      category: d.category,
      dueDate: d.dueDate,
      date: d.date,
      start: d.start,
      end: d.end,
      project: $("#emailProject").value.trim(),
      projectId:
        workspace.projects.find(
          (p) =>
            p.name.toLowerCase() ===
            $("#emailProject").value.trim().toLowerCase(),
        )?.id || "",
      notes: "",
      status: "todo",
      priority: "normal",
      sample: false,
      emailSource: { ...source! },
    }));
    const all = [...workspace.tasks, ...additions];
    const overlap = additions.some((a) =>
      all.some(
        (b) =>
          a.id !== b.id &&
          b.status !== "done" &&
          a.date === b.date &&
          a.start < b.end &&
          a.end > b.start,
      ),
    );
    if (
      overlap &&
      !confirm(
        "มีเวลางานซ้อนกันในตารางหรือในร่างชุดนี้ ต้องการบันทึกต่อหรือไม่?",
      )
    )
      return;
    const old = workspace.tasks;
    workspace.tasks = all;
    if (!save()) {
      workspace.tasks = old;
      message(
        "บันทึกไม่สำเร็จ ร่างงานยังอยู่ กรุณาส่งออกข้อมูลเดิมเพื่อลดความเสี่ยงก่อนลองอีกครั้ง",
      );
      return;
    }
    workspaceUI.anchor = monday(parseDate(additions[0].date));
    workspaceUI.todayOnly = false;
    $("#search").value = "";
    $("#categoryFilter").value = "";
    $("#statusFilter").value = "";
    render();
    dialog.close();
    $("#emailInputForm").reset();
    invalidate();
    toast("เพิ่ม " + additions.length + " งานจากอีเมลแล้ว");
  };
}
