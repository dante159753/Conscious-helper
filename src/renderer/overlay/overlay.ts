import type { OverlayParams } from "../../shared/types";

declare global {
  interface Window {
    electronAPI: {
      sendOverlayResponse: (response: string) => void;
      onOverlayParams: (callback: (params: OverlayParams) => void) => void;
    };
  }
}

const bodyCheckEl = document.getElementById("body-check")!;
const timeCommitEl = document.getElementById("time-commit")!;
const forceWarnEl = document.getElementById("force-warn")!;
const durationText = document.getElementById("duration-text")!;
const commitText = document.getElementById("commit-text")!;
const commitTimeText = document.getElementById("commit-time-text")!;
const countdownEl = document.getElementById("countdown")!;
const audioEl = document.getElementById("sound") as HTMLAudioElement;

function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `已连续游戏 ${hours}小时${mins > 0 ? mins + "分钟" : ""}`;
  return `已连续游戏 ${mins}分钟`;
}

function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

window.electronAPI.onOverlayParams((params: OverlayParams) => {
  const elapsed = Date.now() - params.sessionStartTime;

  // Play sound
  audioEl.src = `../../assets/sounds/${params.soundEffect}.mp3`;
  audioEl.play().catch(() => {});

  if (params.type === "body_check") {
    bodyCheckEl.style.display = "block";
    durationText.textContent = formatDuration(elapsed);
  } else if (params.type === "time_commitment") {
    timeCommitEl.style.display = "block";
    commitText.textContent = formatDuration(elapsed);
    commitTimeText.textContent = `你计划 ${formatTime(params.committedTime!)} 做其他事情\n现在已经 ${formatTime(Date.now())} 了`;
  } else if (params.type === "force_warning") {
    forceWarnEl.style.display = "block";
    let seconds = 60;
    countdownEl.textContent = String(seconds);
    const interval = setInterval(() => {
      seconds--;
      countdownEl.textContent = String(seconds);
      if (seconds <= 0) {
        clearInterval(interval);
        window.electronAPI.sendOverlayResponse("timeout");
      }
    }, 1000);
  }
});

// Button click handlers
document.querySelectorAll("[data-response]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const response = (btn as HTMLElement).dataset.response!;
    audioEl.pause();
    window.electronAPI.sendOverlayResponse(response);
  });
});
