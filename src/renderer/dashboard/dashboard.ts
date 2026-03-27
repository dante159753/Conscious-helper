import type { GameSession } from "../../shared/types";

declare global {
  interface Window {
    electronAPI: {
      getSessions: (from: number, to: number) => Promise<GameSession[]>;
      getReminders: (sessionId: number) => Promise<Array<{ userResponse: string }>>;
      getStats: (from: number, to: number) => Promise<{
        totalSessions: number;
        forcedStops: number;
        voluntaryStops: number;
        totalPlayTimeMs: number;
        avgSessionMs: number;
        commitmentKeptCount: number;
        commitmentTotalCount: number;
        bodyStateDistribution: { good: number; tired: number; very_tired: number };
      }>;
    };
  }
}

declare const Chart: any;

let currentRange: "day" | "week" | "month" = "week";
let currentOffset = 0;
let dailyChart: any = null;
let bodyChart: any = null;

function getRange(): { from: number; to: number; label: string } {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  if (currentRange === "day") {
    const day = new Date(now);
    day.setDate(day.getDate() + currentOffset);
    return {
      from: day.getTime(),
      to: day.getTime() + 86400000,
      label: `${day.getMonth() + 1}/${day.getDate()}`,
    };
  } else if (currentRange === "week") {
    const start = new Date(now);
    start.setDate(start.getDate() - start.getDay() + 1 + currentOffset * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return {
      from: start.getTime(),
      to: end.getTime(),
      label: `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`,
    };
  } else {
    const start = new Date(now.getFullYear(), now.getMonth() + currentOffset, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + currentOffset + 1, 1);
    return {
      from: start.getTime(),
      to: end.getTime(),
      label: `${start.getFullYear()}年${start.getMonth() + 1}月`,
    };
  }
}

function formatMs(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}分`;
  return `${Math.floor(mins / 60)}时${mins % 60}分`;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

async function refresh(): Promise<void> {
  const { from, to, label } = getRange();
  document.getElementById("range-label")!.textContent = label;

  const stats = await window.electronAPI.getStats(from, to);
  const sessions = await window.electronAPI.getSessions(from, to);

  // Stats cards
  document.getElementById("total-sessions")!.textContent = String(stats.totalSessions);
  document.getElementById("avg-duration")!.textContent = formatMs(stats.avgSessionMs);

  const totalEnded = stats.voluntaryStops + stats.forcedStops;
  const volRate = totalEnded > 0 ? Math.round((stats.voluntaryStops / totalEnded) * 100) : 0;
  document.getElementById("voluntary-rate")!.textContent = `${volRate}%`;

  const commitRate = stats.commitmentTotalCount > 0
    ? Math.round((stats.commitmentKeptCount / stats.commitmentTotalCount) * 100)
    : 0;
  document.getElementById("commitment-rate")!.textContent = `${commitRate}%`;

  // Daily bar chart
  const dayBuckets: Record<string, number> = {};
  for (const s of sessions) {
    const d = new Date(s.startTime);
    const key = `${d.getMonth() + 1}/${d.getDate()}`;
    const duration = (s.endTime || Date.now()) - s.startTime;
    dayBuckets[key] = (dayBuckets[key] || 0) + duration;
  }

  const labels = Object.keys(dayBuckets);
  const data = Object.values(dayBuckets).map((ms) => Math.round(ms / 60000));

  if (dailyChart) dailyChart.destroy();
  dailyChart = new Chart(document.getElementById("chart-daily"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "游戏时长 (分钟)",
        data,
        backgroundColor: "#4ecdc4",
        borderRadius: 6,
      }],
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { color: "#888" }, grid: { color: "#333" } },
        x: { ticks: { color: "#888" }, grid: { display: false } },
      },
    },
  });

  // Body state pie chart
  const { good, tired, very_tired } = stats.bodyStateDistribution;
  if (bodyChart) bodyChart.destroy();
  bodyChart = new Chart(document.getElementById("chart-body"), {
    type: "doughnut",
    data: {
      labels: ["很好", "有点累", "很累"],
      datasets: [{
        data: [good, tired, very_tired],
        backgroundColor: ["#4ecdc4", "#f9c74f", "#ff6b6b"],
      }],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom", labels: { color: "#fff" } },
      },
    },
  });

  // Session list
  const sessionsEl = document.getElementById("sessions")!;
  sessionsEl.innerHTML = sessions
    .map((s) => {
      const duration = formatMs((s.endTime || Date.now()) - s.startTime);
      const endClass = s.endReason === "forced" ? "end-forced" : "end-voluntary";
      const endText = s.endReason === "forced" ? "强制停止" : s.endReason === "user_quit" ? "主动停止" : s.endReason === "game_exited" ? "游戏退出" : "进行中";
      return `<div class="session-item">
        <span class="game">${s.gameName}</span>
        <span class="time">${formatTime(s.startTime)} · ${duration}</span>
        <span class="${endClass}">${endText}</span>
      </div>`;
    })
    .join("");
}

// Navigation
document.getElementById("btn-prev")!.addEventListener("click", () => { currentOffset--; refresh(); });
document.getElementById("btn-next")!.addEventListener("click", () => { currentOffset++; refresh(); });
document.getElementById("range-select")!.addEventListener("change", (e) => {
  currentRange = (e.target as HTMLSelectElement).value as any;
  currentOffset = 0;
  refresh();
});

refresh();
