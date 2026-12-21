import { initializeLine } from "./features/line/line";
import { initializeNotifications } from "./features/notifications/notifications";
import { initializeWorkspace, save } from "./state/workspace";
import { initializePlanner } from "./features/planner/planner";
import { render } from "./features/planner/planner-view";
import { showPage } from "./features/projects/projects-view";
import { initializeProjects } from "./features/projects/projects";
import { initializeEmail } from "./features/email/email";
import { initializeAssistant } from "./features/assistant/assistant";
import { initializeDialogs } from "./components/dialog";
import { initializePwa, prepareDevelopment } from "./pwa";
async function start(): Promise<void> {
  await prepareDevelopment();
  initializeWorkspace();
  initializeDialogs();
  initializePlanner();
  initializeEmail();
  initializeProjects();
  initializeLine();
  initializeAssistant();
  render();
  showPage("projects");
  save();
  initializePwa();
  initializeNotifications();
  document.documentElement.dataset.appReady = "true";
}
void start().catch((error: unknown) => {
  console.error(error);
  const notice = document.createElement("p");
  notice.setAttribute("role", "alert");
  notice.textContent =
    "เปิด WorkPlan ไม่สำเร็จ กรุณาตรวจข้อมูลที่บันทึกไว้หรือรีเฟรชหน้า";
  document.body.prepend(notice);
});
