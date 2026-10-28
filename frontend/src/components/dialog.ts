export function closeDialog(id: string): void {
  const dialog = document.getElementById(id);
  if (dialog instanceof HTMLDialogElement) dialog.close();
}
export function initializeDialogs(): void {
  document
    .querySelectorAll<HTMLElement>("[data-close]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        closeDialog(button.dataset.close || ""),
      ),
    );
}
