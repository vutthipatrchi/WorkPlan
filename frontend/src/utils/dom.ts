type Form_taskForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {
    title: HTMLInputElement;
    project: HTMLInputElement;
    date: HTMLInputElement;
    category: HTMLSelectElement;
    start: HTMLInputElement;
    end: HTMLInputElement;
    priority: HTMLSelectElement;
    status: RadioNodeList;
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
type Form_memberForm = HTMLFormElement & {
  elements: HTMLFormControlsCollection & {
    name: HTMLInputElement;
    role: HTMLSelectElement;
    note: HTMLInputElement;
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
interface Elements {
  "#schedulePage": HTMLElement;
  "#fromEmail": HTMLButtonElement;
  "#newTask": HTMLButtonElement;
  "#offlineNotice": HTMLElement;
  "#period": HTMLElement;
  "#prev": HTMLButtonElement;
  "#next": HTMLButtonElement;
  "#goToday": HTMLButtonElement;
  "#search": HTMLInputElement;
  "#categoryFilter": HTMLSelectElement;
  "#statusFilter": HTMLSelectElement;
  "#content": HTMLElement;
  "#projectsPage": HTMLElement;
  "#newProject": HTMLButtonElement;
  "#quickProject": HTMLFormElement;
  "#newProjectName": HTMLInputElement;
  "#quickProjectMessage": HTMLElement;
  "#projectSearch": HTMLInputElement;
  "#projectCards": HTMLElement;
  "#dashboardPage": HTMLElement;
  "#dashboardContent": HTMLElement;
  "#startSummary": HTMLButtonElement;
  "#openPortfolio": HTMLButtonElement;
  "#portfolioPage": HTMLElement;
  "#portfolioStep": HTMLElement;
  "#storyPick": HTMLElement;
  "#storyMe": HTMLInputElement;
  "#storyProjects": HTMLElement;
  "#storyMessage": HTMLElement;
  "#storyEdit": HTMLElement;
  "#storyFields": HTMLElement;
  "#storyDoc": HTMLElement;
  "#storyPages": HTMLElement;
  "#copyStories": HTMLButtonElement;
  "#printStories": HTMLButtonElement;
  "#summaryCheck": HTMLElement;
  "#summaryCheckTitle": HTMLElement;
  "#summaryNotes": HTMLInputElement;
  "#summaryHideNames": HTMLInputElement;
  "#summaryText": HTMLElement;
  "#summaryError": HTMLElement;
  "#summaryStatus": HTMLElement;
  "#cancelSummary": HTMLButtonElement;
  "#sendSummary": HTMLButtonElement;
  "#summaryResult": HTMLElement;
  "#summaryResultTitle": HTMLElement;
  "#summaryTime": HTMLElement;
  "#summaryHeadline": HTMLElement;
  "#summaryPoints": HTMLElement;
  "#summaryAgain": HTMLButtonElement;
  "#closeSummary": HTMLButtonElement;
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
  "#editorMeta": HTMLElement;
  "#statusField": HTMLFieldSetElement;
  "#progressSection": HTMLElement;
  "#updateText": HTMLTextAreaElement;
  "#addUpdate": HTMLButtonElement;
  "#updateList": HTMLOListElement;
  "#showDetails": HTMLButtonElement;
  "#taskDetails": HTMLElement;
  "#timeFields": HTMLElement;
  "#dueField": HTMLElement;
  "#toggleTime": HTMLButtonElement;
  "#toggleDue": HTMLButtonElement;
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
  "#projectMore": HTMLDetailsElement;
  "#projectMessage": HTMLElement;
  "#deleteProject": HTMLButtonElement;
  "#peopleOptions": HTMLElement;
  "#memberDialog": HTMLDialogElement;
  "#memberForm": Form_memberForm;
  "#memberMessage": HTMLElement;
  "#removeMember": HTMLButtonElement;
  "#followupDialog": HTMLDialogElement;
  "#followupForm": Form_followupForm;
  "#followupMessage": HTMLElement;
  "#deleteFollowup": HTMLButtonElement;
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
  const target = event.target;
  if (target instanceof HTMLElement) return target;
  // Clicks can land on an SVG icon inside a button.
  const parent =
    target instanceof Element
      ? target.closest<HTMLElement>("button, summary")
      : null;
  return parent || document.body;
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
/** Re-rendering replaces nodes; put keyboard focus back on the same control. */
export function keepFocus(update: () => void): void {
  const active = document.activeElement;
  const key =
    active instanceof HTMLElement
      ? ["check", "edit", "projectDetail", "jump", "keep"].find(
          (k) => active.dataset[k],
        )
      : undefined;
  const value = key && (active as HTMLElement).dataset[key];
  const isText = (el: unknown): el is HTMLInputElement | HTMLTextAreaElement =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && el.type === "text");
  const caret = isText(active)
    ? [active.selectionStart, active.selectionEnd]
    : null;
  update();
  if (!key || active?.isConnected) return;
  const attr = key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  const next = [
    ...document.querySelectorAll<HTMLElement>(
      `.app-page:not([hidden]) [data-${attr}]`,
    ),
  ].find((el) => el.dataset[key] === value);
  next?.focus({ preventScroll: true });
  if (caret && isText(next)) next.setSelectionRange(caret[0], caret[1]);
}
