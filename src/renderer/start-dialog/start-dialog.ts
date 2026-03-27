declare global {
  interface Window {
    electronAPI: {
      sendStartDialogResult: (result: unknown) => void;
      sendStartDialogCancel: () => void;
    };
  }
}

const modeSelect = document.getElementById("mode-select")!;
const timeInput = document.getElementById("time-input")!;
const btnHasPlans = document.getElementById("btn-has-plans")!;
const btnNoPlans = document.getElementById("btn-no-plans")!;
const btnConfirm = document.getElementById("btn-confirm")!;
const btnBack = document.getElementById("btn-back")!;
const commitTimeEl = document.getElementById("commit-time") as HTMLInputElement;
const commitDurationEl = document.getElementById("commit-duration") as HTMLInputElement;

btnNoPlans.addEventListener("click", () => {
  window.electronAPI.sendStartDialogResult({
    mode: "no_plans",
    committedTime: null,
  });
});

btnHasPlans.addEventListener("click", () => {
  modeSelect.style.display = "none";
  timeInput.style.display = "block";
});

btnBack.addEventListener("click", () => {
  timeInput.style.display = "none";
  modeSelect.style.display = "flex";
});

btnConfirm.addEventListener("click", () => {
  let committedTime: number | null = null;

  if (commitTimeEl.value) {
    const [h, m] = commitTimeEl.value.split(":").map(Number);
    const target = new Date();
    target.setHours(h, m, 0, 0);
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1); // next day if time already passed
    }
    committedTime = target.getTime();
  } else if (commitDurationEl.value) {
    const mins = parseInt(commitDurationEl.value, 10);
    if (mins > 0) {
      committedTime = Date.now() + mins * 60 * 1000;
    }
  }

  if (committedTime === null) {
    commitTimeEl.style.borderColor = "#ff6b6b";
    return;
  }

  window.electronAPI.sendStartDialogResult({
    mode: "has_plans",
    committedTime,
  });
});

// Prevent closing window
window.addEventListener("beforeunload", (e) => {
  e.preventDefault();
});
