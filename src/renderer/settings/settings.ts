declare global {
  interface Window {
    electronAPI: {
      getGames: () => Promise<Array<{ id: number; gameName: string; processName: string; exePath: string | null }>>;
      addGame: (name: string, process: string, exePath: string | null) => Promise<number>;
      removeGame: (id: number) => Promise<void>;
      getConfig: () => Promise<Record<string, unknown>>;
      setConfig: (key: string, value: unknown) => Promise<void>;
      getRunningProcesses: () => Promise<string[]>;
      parseLnk: (path: string) => Promise<{ gameName: string; processName: string; exePath: string }>;
      parseExe: (path: string) => Promise<{ gameName: string; processName: string; exePath: string }>;
    };
  }
}

const gameListEl = document.getElementById("game-list")!;
const dropZone = document.getElementById("drop-zone")!;
const processPickerOverlay = document.getElementById("process-picker-overlay")!;
const processListEl = document.getElementById("process-list")!;
const processSearch = document.getElementById("process-search") as HTMLInputElement;
const manualForm = document.getElementById("manual-form")!;

let allProcesses: string[] = [];;

// --- Game list rendering ---

async function renderGameList(): Promise<void> {
  const games = await window.electronAPI.getGames();
  gameListEl.innerHTML = games
    .map(
      (g) => `
    <div class="game-item">
      <div>
        <span class="name">${g.gameName}</span>
        <span class="process">(${g.processName})</span>
      </div>
      <button data-remove-id="${g.id}">删除</button>
    </div>`
    )
    .join("");

  gameListEl.querySelectorAll("[data-remove-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await window.electronAPI.removeGame(Number((btn as HTMLElement).dataset.removeId));
      renderGameList();
    });
  });
}

// --- Drag & drop ---

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  const files = e.dataTransfer?.files;
  if (!files) return;

  for (const file of Array.from(files)) {
    const filePath = (file as any).path as string;
    try {
      let info;
      if (filePath.toLowerCase().endsWith(".lnk")) {
        info = await window.electronAPI.parseLnk(filePath);
      } else if (filePath.toLowerCase().endsWith(".exe")) {
        info = await window.electronAPI.parseExe(filePath);
      } else {
        continue;
      }
      await window.electronAPI.addGame(info.gameName, info.processName, info.exePath);
    } catch (err) {
      console.error("Failed to parse dropped file:", err);
    }
  }
  renderGameList();
});

// --- Running process picker ---

function renderProcessList(filter: string): void {
  const filtered = allProcesses.filter((p) =>
    p.toLowerCase().includes(filter.toLowerCase())
  );
  processListEl.innerHTML = filtered
    .map((p) => `<div class="process-item"><span>${p}</span><button data-process="${p}">添加</button></div>`)
    .join("");

  processListEl.querySelectorAll("[data-process]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const processName = (btn as HTMLElement).dataset.process!;
      const gameName = processName.replace(/\.exe$/i, "");
      await window.electronAPI.addGame(gameName, processName, null);
      closeProcessPicker();
      renderGameList();
    });
  });
}

function closeProcessPicker(): void {
  processPickerOverlay.style.display = "none";
  processSearch.value = "";
  allProcesses = [];
}

document.getElementById("btn-from-running")!.addEventListener("click", async () => {
  processPickerOverlay.style.display = "flex";
  processSearch.value = "";
  processListEl.innerHTML = "<div style='padding:16px;color:#888;text-align:center'>加载中...</div>";
  processSearch.focus();

  const processes = await window.electronAPI.getRunningProcesses();
  allProcesses = [...new Set(processes)].sort();
  renderProcessList("");
});

processSearch.addEventListener("input", () => renderProcessList(processSearch.value));

document.getElementById("btn-close-picker")!.addEventListener("click", closeProcessPicker);

// Click overlay backdrop to close
processPickerOverlay.addEventListener("click", (e) => {
  if (e.target === processPickerOverlay) closeProcessPicker();
});

// --- Manual add ---

document.getElementById("btn-manual-add")!.addEventListener("click", () => {
  manualForm.style.display = "block";
});

document.getElementById("btn-manual-confirm")!.addEventListener("click", async () => {
  const name = (document.getElementById("manual-name") as HTMLInputElement).value.trim();
  const process = (document.getElementById("manual-process") as HTMLInputElement).value.trim();
  if (!name || !process) return;
  await window.electronAPI.addGame(name, process, null);
  manualForm.style.display = "none";
  renderGameList();
});

document.getElementById("btn-manual-cancel")!.addEventListener("click", () => {
  manualForm.style.display = "none";
});

// --- Config ---

async function loadConfig(): Promise<void> {
  const config = await window.electronAPI.getConfig();
  document.querySelectorAll("[data-key]").forEach((el) => {
    const key = (el as HTMLElement).dataset.key!;
    const unit = Number((el as HTMLElement).dataset.unit || "1");
    const value = config[key];
    if (el instanceof HTMLInputElement) {
      el.value = String(Number(value) / unit);
    } else if (el instanceof HTMLSelectElement) {
      el.value = String(value);
    }
  });
}

document.querySelectorAll("[data-key]").forEach((el) => {
  el.addEventListener("change", () => {
    const key = (el as HTMLElement).dataset.key!;
    const unit = Number((el as HTMLElement).dataset.unit || "1");
    let value: unknown;
    if (el instanceof HTMLInputElement && el.type === "number") {
      value = Number(el.value) * unit;
    } else if (el instanceof HTMLSelectElement) {
      value = el.value;
    }
    window.electronAPI.setConfig(key, value);
  });
});

// --- Init ---
renderGameList();
loadConfig();
