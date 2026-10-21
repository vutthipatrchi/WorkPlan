import plannerUrl from "./legacy/planner-project.js?url";
import emailUrl from "./legacy/email-project.js?url";
import projectsUrl from "./legacy/projects.js?url";
import assistantUrl from "./legacy/assistant.js?url";
import { loadWorkspace, saveWorkspace } from "./services/storage";
import { initializePwa, prepareDevelopment } from "./pwa";

function loadClassicScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Cannot load " + src));
    document.body.append(script);
  });
}

async function start(): Promise<void> {
  await prepareDevelopment();
  window.workplanStorage = { load: loadWorkspace, save: saveWorkspace };
  // Existing features share lexical globals, so preserve classic-script order.
  // Vite emits these files with content hashes for safe production updates.
  for (const src of [plannerUrl, emailUrl, projectsUrl, assistantUrl]) {
    await loadClassicScript(src);
  }
  initializePwa();
  document.documentElement.dataset.appReady = "true";
}

void start().catch((error: unknown) => {
  console.error(error);
  const notice = document.createElement("p");
  notice.setAttribute("role", "alert");
  notice.textContent =
    "เปิด WorkPlan ไม่สำเร็จ กรุณารีเฟรช หรือตรวจว่าเซิร์ฟเวอร์ยังทำงานอยู่";
  document.body.prepend(notice);
});
