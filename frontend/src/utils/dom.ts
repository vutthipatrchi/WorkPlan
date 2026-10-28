type Form_taskForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {
    title: HTMLInputElement;
    project: HTMLInputElement;
    date: HTMLInputElement;
    category: HTMLSelectElement;
    start: HTMLInputElement;
    end: HTMLInputElement;
    priority: HTMLSelectElement;
    status: HTMLSelectElement;
    dueDate: HTMLInputElement;
    notes: HTMLTextAreaElement;
  };
};
type Form_emailInputForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {};
};
type Form_projectForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {
    name: HTMLInputElement;
    brief: HTMLTextAreaElement;
    goal: HTMLTextAreaElement;
    sponsor: HTMLInputElement;
    owner: HTMLInputElement;
    status: HTMLSelectElement;
    priority: HTMLSelectElement;
    milestone: HTMLInputElement;
    milestoneDate: HTMLInputElement;
    measure: HTMLInputElement;
    baseline: HTMLInputElement;
    target: HTMLInputElement;
    actual: HTMLInputElement;
    evidence: HTMLInputElement;
    notes: HTMLTextAreaElement;
  };
};
type Form_followupForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {
    projectId: HTMLSelectElement;
    question: HTMLTextAreaElement;
    type: HTMLSelectElement;
    owner: HTMLInputElement;
    dueDate: HTMLInputElement;
    status: HTMLSelectElement;
    resolution: HTMLTextAreaElement;
  };
};
type Form_aiChatForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {};
};
interface Elements {
  "#sampleBanner": HTMLElement;
  "#clearSamples": HTMLButtonElement;
  "#emailExample": HTMLButtonElement;
  "#schedulePage": HTMLElement;
  "#fromEmail": HTMLButtonElement;
  "#newTask": HTMLButtonElement;
  "#offlineNotice": HTMLElement;
  "#total": HTMLElement;
  "#hours": HTMLElement;
  "#completed": HTMLElement;
  "#period": HTMLElement;
  "#prev": HTMLButtonElement;
  "#next": HTMLButtonElement;
  "#goToday": HTMLButtonElement;
  "#weekView": HTMLButtonElement;
  "#listView": HTMLButtonElement;
  "#search": HTMLInputElement;
  "#categoryFilter": HTMLSelectElement;
  "#statusFilter": HTMLSelectElement;
  "#content": HTMLElement;
  "#legend": HTMLElement;
  "#projectsPage": HTMLElement;
  "#newProject": HTMLButtonElement;
  "#projectStats": HTMLElement;
  "#projectSearch": HTMLInputElement;
  "#projectStatusFilter": HTMLSelectElement;
  "#projectCards": HTMLElement;
  "#followupsPage": HTMLElement;
  "#newFollowup": HTMLButtonElement;
  "#followupProjectFilter": HTMLSelectElement;
  "#followupStateFilter": HTMLSelectElement;
  "#followupCards": HTMLElement;
  "#reportPage": HTMLElement;
  "#reportStart": HTMLInputElement;
  "#reportEnd": HTMLInputElement;
  "#reportProject": HTMLSelectElement;
  "#generateReport": HTMLButtonElement;
  "#reportText": HTMLTextAreaElement;
  "#downloadReport": HTMLButtonElement;
  "#copyReport": HTMLButtonElement;
  "#export": HTMLButtonElement;
  "#import": HTMLButtonElement;
  "#editor": HTMLDialogElement;
  "#close": HTMLButtonElement;
  "#taskForm": Form_taskForm;
  "#emailOrigin": HTMLDetailsElement;
  "#emailOriginContent": HTMLElement;
  "#formMessage": HTMLElement;
  "#delete": HTMLButtonElement;
  "#cancel": HTMLButtonElement;
  "#file": HTMLInputElement;
  "#toast": HTMLElement;
  "#installGuide": HTMLDialogElement;
  "#closeInstallGuide": HTMLButtonElement;
  "#installInstructions": HTMLElement;
  "#confirmInstall": HTMLButtonElement;
  "#emailDialog": HTMLDialogElement;
  "#closeEmail": HTMLButtonElement;
  "#emailInputForm": Form_emailInputForm;
  "#emailSubject": HTMLInputElement;
  "#emailSender": HTMLInputElement;
  "#emailProject": HTMLInputElement;
  "#emailUrl": HTMLInputElement;
  "#emailBody": HTMLTextAreaElement;
  "#draftArea": HTMLElement;
  "#draftCount": HTMLElement;
  "#addEmailDraft": HTMLButtonElement;
  "#drafts": HTMLElement;
  "#emailMessage": HTMLElement;
  "#saveEmailDrafts": HTMLButtonElement;
  "#projectOptions": HTMLElement;
  "#projectDialog": HTMLDialogElement;
  "#projectForm": Form_projectForm;
  "#projectMessage": HTMLElement;
  "#deleteProject": HTMLButtonElement;
  "#followupDialog": HTMLDialogElement;
  "#followupForm": Form_followupForm;
  "#followupMessage": HTMLElement;
  "#deleteFollowup": HTMLButtonElement;
  "#projectDetailDialog": HTMLDialogElement;
  "#projectDetailContent": HTMLElement;
  "#aiBackdrop": HTMLButtonElement;
  "#aiPanel": HTMLElement;
  "#closeAI": HTMLButtonElement;
  "#aiStatus": HTMLElement;
  "#refreshAI": HTMLButtonElement;
  "#loginAI": HTMLButtonElement;
  "#logoutAI": HTMLButtonElement;
  "#aiModel": HTMLSelectElement;
  "#aiContextSelect": HTMLSelectElement;
  "#aiContextCount": HTMLElement;
  "#aiContextPreview": HTMLElement;
  "#aiConversation": HTMLElement;
  "#aiError": HTMLElement;
  "#aiChatForm": Form_aiChatForm;
  "#aiPrompt": HTMLTextAreaElement;
  "#clearAI": HTMLButtonElement;
  "#sendAI": HTMLButtonElement;
}
export function $<K extends keyof Elements>(selector: K): Elements[K];
export function $(selector: string): HTMLElement;
export function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error("Missing element: " + selector);
  return el;
}
export function field(
  form: HTMLFormElement,
  name: string,
): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null {
  const el = form.elements.namedItem(name);
  return el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
    ? el
    : null;
}
export function fillForm(form: HTMLFormElement, values: object): void {
  for (const [key, value] of Object.entries(values)) {
    const input = field(form, key);
    if (input && typeof value === "string") input.value = value;
  }
}
export function formValues(form: HTMLFormElement): Record<string, string> {
  return Object.fromEntries(
    [...new FormData(form)].map(([key, value]) => [key, String(value)]),
  );
}
export function eventElement(event: Event): HTMLElement {
  if (!(event.target instanceof HTMLElement))
    throw new Error("Invalid event target");
  return event.target;
}
export function esc(value: unknown): string {
  const chars: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (c) => chars[c]);
}
export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
