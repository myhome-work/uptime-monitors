declare const Chart: any;

const API_BASE = "";

interface Monitor {
  id: number;
  name: string;
  url: string;
  is_active: boolean;
  last_status: "UP" | "DOWN" | "UNKNOWN";
  last_latency_ms: number | null;
}

interface Heartbeat {
  id: number;
  monitor_id: number;
  status: string;
  status_code: number | null;
  latency_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

const tbody = document.getElementById("monitors-body") as HTMLTableSectionElement;
const form = document.getElementById("monitor-form") as HTMLFormElement;
const nameInput = document.getElementById("name") as HTMLInputElement;
const urlInput = document.getElementById("url") as HTMLInputElement;
const alertBanner = document.getElementById("alert-banner") as HTMLDivElement;
const alertText = document.getElementById("alert-text") as HTMLSpanElement;
const toggleSoundBtn = document.getElementById("toggle-sound") as HTMLButtonElement;

let soundEnabled = true;
let audioCtx: AudioContext | null = null;
let alarmInterval: number | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  } catch (e) {
    console.warn("AudioContext diblokir:", e);
    return null;
  }
}

function playAlertBeep(): void {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(880, ctx.currentTime);
  gain.gain.setValueAtTime(0.25, ctx.currentTime);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start();
  osc.stop(ctx.currentTime + 0.35);
}

function startAlarm(): void {
  if (alarmInterval !== null || !soundEnabled) return;
  playAlertBeep(); // Bunyi pertama langsung keluar
  alarmInterval = window.setInterval(() => {
    if (soundEnabled) {
      playAlertBeep();
    }
  }, 1500); // Ulangi setiap 1,5 detik
}

function stopAlarm(): void {
  if (alarmInterval !== null) {
    clearInterval(alarmInterval);
    alarmInterval = null;
  }
}

toggleSoundBtn?.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    toggleSoundBtn.textContent = "Suara: ON";
    toggleSoundBtn.classList.remove("off");
    // Jika masih ada banner DOWN yang tampil, mulai alarm lagi
    if (!alertBanner.classList.contains("hidden")) {
      startAlarm();
    } else {
      playAlertBeep();
    }
  } else {
    toggleSoundBtn.textContent = "Suara: OFF";
    toggleSoundBtn.classList.add("off");
    stopAlarm(); // Langsung hentikan suara
  }
});


async function fetchMonitors(): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/monitors`);
    const data: Monitor[] = await res.json();
    renderTable(data);
  } catch {
    tbody.innerHTML = `<tr><td colspan="5">Gagal terhubung ke API</td></tr>`;
  }
}

function renderTable(monitors: Monitor[]): void {
  if (monitors.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5">Belum ada monitor. Tambahkan di atas.</td></tr>`;
    return;
  }

  tbody.innerHTML = monitors
    .map((m) => {
      const latency = m.last_latency_ms !== null ? `${m.last_latency_ms} ms` : "-";
      const safeName = m.name.replace(/'/g, "\\'");
      const toggleLabel = m.is_active ? "Pause" : "Resume";
      const toggleClass = m.is_active ? "btn-pause" : "btn-resume";
      return `
        <tr>
          <td>${escapeHTML(m.name)}</td>
          <td>${escapeHTML(m.url)}</td>
          <td><span class="badge ${m.last_status}">${m.last_status}</span></td>
          <td>${latency}</td>
          <td class="aksi-cell">
	    <button class="${toggleClass}" data-id="${m.id}" data-action="toggle">${toggleLabel}</button>
            <button class="btn-history" onclick="openHistoryModal(${m.id}, '${escapeHTML(safeName)}')">Riwayat</button>
            <button class="delete" data-id="${m.id}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join("");
      const downMonitors = monitors.filter((m) => m.is_active && m.last_status === "DOWN");

  if (downMonitors.length > 0) {
    const names = downMonitors.map((m) => m.name).join(", ");
    alertText.textContent = `⚠️ ${downMonitors.length} monitor DOWN: ${names}`;
    alertBanner.classList.remove("hidden");
    startAlarm();
  } else {
    alertBanner.classList.add("hidden");
    stopAlarm();
  }
}


function escapeHTML(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
	};
    return map[ch];
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_BASE}/api/monitors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: nameInput.value,
      url: urlInput.value,
      interval_seconds: 60,
    }),
  });
  nameInput.value = "";
  urlInput.value = "";
  await fetchMonitors();
});

tbody.addEventListener("click", async (e) => {
  const target = e.target as HTMLElement;
  if (target.classList.contains("delete") && target.dataset.id) {
    await fetch(`${API_BASE}/api/monitors/${target.dataset.id}`, {
      method: "DELETE",
    });
    await fetchMonitors();
  } else if (target.dataset.action === "toggle" && target.dataset.id) {
    await fetch(`${API_BASE}/api/monitors/${target.dataset.id}/toggle`, {
      method: "PATCH",
    });
    await fetchMonitors();
  }
});

fetchMonitors();
setInterval(fetchMonitors, 15000);

let latencyChartInstance: any = null;

async function openHistoryModal(monitorId: number, monitorName: string): Promise<void> {
  const modal = document.getElementById("historyModal");
  const title = document.getElementById("modalTitle");
  const historyBody = document.getElementById("historyTableBody");

  if (!modal || !title || !historyBody) return;

  title.textContent = `Riwayat & Latensi: ${monitorName}`;
  historyBody.innerHTML = `<tr><td colspan="5">Memuat data...</td></tr>`;
  modal.classList.remove("hidden");

  try {
    const res = await fetch(`${API_BASE}/api/monitors/${monitorId}/heartbeats`);
    if (!res.ok) throw new Error("Gagal mengambil riwayat");
    const data: Heartbeat[] = await res.json();

    if (data.length === 0) {
      historyBody.innerHTML = `<tr><td colspan="5">Belum ada data riwayat.</td></tr>`;
    } else {
      historyBody.innerHTML = data
        .map((item: Heartbeat) => {
          const waktu = new Date(item.checked_at).toLocaleTimeString("id-ID");
          const code = item.status_code ?? "-";
          const latency = item.latency_ms !== null ? `${item.latency_ms} ms` : "-";
          const err = item.error_message ? escapeHTML(item.error_message) : "-";
          return `
            <tr>
              <td>${waktu}</td>
              <td><strong>${item.status}</strong></td>
              <td>${code}</td>
              <td>${latency}</td>
              <td>${err}</td>
            </tr>
          `;
        })
        .join("");
    }

    const chartData = [...data].reverse();
    const labels = chartData.map((item: Heartbeat) =>
      new Date(item.checked_at).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      })
    );
    const latencies = chartData.map((item: Heartbeat) => item.latency_ms ?? 0);

    const canvas = document.getElementById("latencyChart") as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (latencyChartInstance) {
      latencyChartInstance.destroy();
    }

    latencyChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Latency (ms)",
            data: latencies,
            borderColor: "#38bdf8",
            backgroundColor: "rgba(56, 189, 248, 0.2)",
            fill: true,
            tension: 0.3,
            pointRadius: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: { color: "#cbd5e1" },
            grid: { color: "#334155" },
          },
          x: {
            ticks: { color: "#cbd5e1" },
            grid: { color: "#334155" },
          },
        },
        plugins: {
          legend: { labels: { color: "#f8fafc" } },
        },
      },
    });
  } catch (err) {
    historyBody.innerHTML = `<tr><td colspan="5">Gagal memuat riwayat.</td></tr>`;
    console.error(err);
  }
}

(window as any).openHistoryModal = openHistoryModal;

const closeModalBtn = document.getElementById("closeModalBtn");
if (closeModalBtn) {
  closeModalBtn.addEventListener("click", () => {
    document.getElementById("historyModal")?.classList.add("hidden");
  });
}

const historyModal = document.getElementById("historyModal");
if (historyModal) {
  historyModal.addEventListener("click", (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.id === "historyModal") {
      target.classList.add("hidden");
    }
  });
}
