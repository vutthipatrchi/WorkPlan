import type {
  Category,
  Project,
  Followup,
  MemberRole,
  TaskStatus,
} from "./workspace";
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
/** In the order they are listed. */
export const MEMBER_ROLE: Record<MemberRole, string> = {
  owner: "ผู้รับผิดชอบหลัก",
  support: "ผู้สนับสนุน",
  sponsor: "ผู้มอบหมาย",
};
export const FOLLOWUP_TYPE: Record<Followup["type"], string> = {
  waiting: "รอข้อมูล / คำตอบ",
  decision: "รอการตัดสินใจ",
  issue: "ปัญหา / ความเสี่ยง",
};
export const TASK_STATUS: Record<TaskStatus, string> = {
  todo: "ยังไม่เริ่ม",
  progress: "กำลังทำ",
  waiting: "รอคนอื่น",
  done: "เสร็จแล้ว",
};
