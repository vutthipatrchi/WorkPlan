import type { Category, Project, Followup } from "./workspace";
export const CATS: Record<Category, { label: string }> = {
  meeting: { label: "ประชุม / สัมภาษณ์" },
  requirement: { label: "เก็บ Requirement" },
  analysis: { label: "วิเคราะห์ / ออกแบบ" },
  document: { label: "จัดทำเอกสาร" },
  uat: { label: "UAT / ตรวจสอบ" },
  other: { label: "งานอื่น ๆ" },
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
