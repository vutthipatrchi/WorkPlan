import type { Category, Project, Followup } from "./workspace";
export const CATS: Record<
  Category,
  { label: string; color: string; bg: string }
> = {
  meeting: { label: "ประชุม / สัมภาษณ์", color: "#bd9de9", bg: "#2d2544" },
  requirement: { label: "เก็บ Requirement", color: "#91b0ff", bg: "#223253" },
  analysis: { label: "วิเคราะห์ / ออกแบบ", color: "#84d2bd", bg: "#1b3838" },
  document: { label: "จัดทำเอกสาร", color: "#e4c27d", bg: "#3c3225" },
  uat: { label: "UAT / ตรวจสอบ", color: "#e7a0b2", bg: "#3c293c" },
  other: { label: "งานอื่น ๆ", color: "#adbbd4", bg: "#29344b" },
};
export const PROJECT_STATUS: Record<Project["status"], string> = {
  intake: "รอทำโจทย์ให้ชัด",
  active: "กำลังดำเนินการ",
  blocked: "ติดขัด",
  done: "เสร็จแล้ว",
  paused: "พักไว้",
};
export const FOLLOWUP_TYPE: Record<Followup["type"], string> = {
  waiting: "รอข้อมูล / คำตอบ",
  decision: "รอการตัดสินใจ",
  issue: "ปัญหา / ความเสี่ยง",
};
