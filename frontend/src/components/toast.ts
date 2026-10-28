import { $ } from "../utils/dom";
let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(message: string): void {
  $("#toast").textContent = message;
  $("#toast").style.display = "block";
  clearTimeout(timer);
  timer = setTimeout(() => {
    $("#toast").style.display = "none";
  }, 3500);
}
