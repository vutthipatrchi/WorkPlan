interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing element: " + id);
  return node as T;
}
export async function prepareDevelopment(): Promise<void> {
  if (!import.meta.env.DEV || !("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  const own = registrations.filter((r) => r.scope === location.origin + "/");
  await Promise.all(own.map((r) => r.unregister()));
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((k) => k.startsWith("ba-dayplan-"))
      .map((k) => caches.delete(k)),
  );
  if (navigator.serviceWorker.controller && own.length) {
    location.reload();
    await new Promise<void>(() => {});
  }
}
export function initializePwa(): void {
  let installPrompt: InstallPromptEvent | null = null;
  const buttons = document.querySelectorAll<HTMLButtonElement>(".install-app");
  const guide = element<HTMLDialogElement>("installGuide");
  const confirmButton = element<HTMLButtonElement>("confirmInstall");
  const instructions = element("installInstructions");
  const standalone = matchMedia("(display-mode: standalone)");
  const sync = () =>
    buttons.forEach((b) => {
      b.hidden =
        standalone.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
    });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as InstallPromptEvent;
    sync();
    if (guide.open) confirmButton.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    guide.close();
    buttons.forEach((b) => {
      b.hidden = true;
    });
  });
  standalone.addEventListener("change", sync);
  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      confirmButton.hidden = !installPrompt;
      instructions.textContent = installPrompt
        ? "กดติดตั้งแอป แล้วทำตามหน้าต่างยืนยันของเบราว์เซอร์"
        : "เปิดใน Chrome หรือ Edge แล้วเลือกติดตั้งแอปจากเมนูเบราว์เซอร์ สำหรับ Safari ให้ใช้เพิ่มไปยังหน้าจอโฮมหรือ Add to Dock";
      guide.showModal();
    }),
  );
  element("closeInstallGuide").onclick = () => guide.close();
  confirmButton.onclick = async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    confirmButton.disabled = true;
    try {
      await prompt.prompt();
      await prompt.userChoice;
      guide.close();
    } catch {
      instructions.textContent =
        "เปิดเมนูเบราว์เซอร์และเลือกติดตั้งแอปเพื่อลองอีกครั้ง";
    } finally {
      confirmButton.disabled = false;
      confirmButton.hidden = true;
    }
  };
  const connectivity = () => {
    element("offlineNotice").hidden = navigator.onLine;
  };
  window.addEventListener("online", connectivity);
  window.addEventListener("offline", connectivity);
  connectivity();
  sync();
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    // Scripts load asynchronously; the window load event may already have fired.
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch((error) => {
        console.warn("Offline support unavailable", error);
      });
  }
}
