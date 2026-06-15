(() => {
  "use strict";

  // --- DOM Refs ---
  const luxValueEl = document.getElementById("lux-value");
  const waveValueEl = document.getElementById("wave-value");
  const luxBar = document.getElementById("lux-bar");
  const spectrumNeedle = document.getElementById("spectrum-needle");
  const colorNameEl = document.getElementById("color-name");
  const swatchBox = document.getElementById("swatch-box");
  const swatchHex = document.getElementById("swatch-hex");
  const swatchLabel = document.getElementById("swatch-label");

  // --- Camera Selector DOM Refs ---
  const cameraSelector = document.getElementById("camera-selector");
  const btnCameraToggle = document.getElementById("btn-camera-toggle");
  const cameraDropdown = document.getElementById("camera-dropdown");
  const cameraListEl = document.getElementById("camera-list");
  const btnCameraRefresh = document.getElementById("btn-camera-refresh");
  const cameraActiveLabel = document.getElementById("camera-active-label");
  const connectionBadge = document.getElementById("connection-badge");

  const btnCapture = document.getElementById("btn-capture");
  const btnCalibrate = document.getElementById("btn-calibrate");
  const btnReset = document.getElementById("btn-reset");
  const expCounter = document.getElementById("exp-counter");
  const expLabel = document.getElementById("exp-label");
  const expHint = document.getElementById("experiment-hint");

  const historySection = document.getElementById("history-section");
  const historyList = document.getElementById("history-list");
  const historyCount = document.getElementById("history-count");

  // --- Custom Modal Refs & Helpers ---
  const customModal = document.getElementById("custom-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalMessage = document.getElementById("modal-message");
  const modalBtnCancel = document.getElementById("modal-btn-cancel");
  const modalBtnOk = document.getElementById("modal-btn-ok");
  const modalClose = document.getElementById("modal-close");

  let modalResolve = null;

  function showModal(
    title,
    message,
    isConfirm = false,
    okText = "OK",
    cancelText = "Batal",
  ) {
    return new Promise((resolve) => {
      modalResolve = resolve;
      modalTitle.textContent = title;
      modalMessage.textContent = message;
      modalBtnOk.textContent = okText;
      modalBtnCancel.textContent = cancelText;

      if (isConfirm) {
        modalBtnCancel.classList.remove("hidden");
      } else {
        modalBtnCancel.classList.add("hidden");
      }

      customModal.classList.remove("hidden");
      customModal.offsetHeight; // force reflow
      customModal.classList.add("modal-backdrop--active");
    });
  }

  function hideModal(value) {
    customModal.classList.remove("modal-backdrop--active");
    setTimeout(() => {
      customModal.classList.add("hidden");
    }, 250);
    if (modalResolve) {
      modalResolve(value);
      modalResolve = null;
    }
  }

  modalBtnOk.addEventListener("click", () => hideModal(true));
  modalBtnCancel.addEventListener("click", () => hideModal(false));
  modalClose.addEventListener("click", () => hideModal(false));

  const POLL_MS = 400;
  const LUX_CEIL = 1000;
  const SPECTRUM_MIN = 380;
  const SPECTRUM_MAX = 700;
  const MAX_EXP = 9;

  let chartInstances = {};
  let lastRenderedCount = 0;

  // --- Camera Management ---

  let cameraDropdownOpen = false;

  btnCameraToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    cameraDropdownOpen = !cameraDropdownOpen;
    if (cameraDropdownOpen) {
      cameraDropdown.classList.remove("hidden");
      cameraSelector.classList.add("open");
      loadCameraList();
    } else {
      cameraDropdown.classList.add("hidden");
      cameraSelector.classList.remove("open");
    }
  });

  document.addEventListener("click", (e) => {
    if (cameraDropdownOpen && !cameraSelector.contains(e.target)) {
      cameraDropdownOpen = false;
      cameraDropdown.classList.add("hidden");
      cameraSelector.classList.remove("open");
    }
  });

  btnCameraRefresh.addEventListener("click", (e) => {
    e.stopPropagation();
    loadCameraList(true);
  });

  async function loadCameraList(forceRefresh = false) {
    if (forceRefresh) {
      cameraListEl.innerHTML =
        '<div class="camera-list-loading">Mendeteksi kamera…</div>';
      btnCameraRefresh.classList.add("spinning");
    }

    try {
      const url = forceRefresh
        ? "/api/camera/list?refresh=true"
        : "/api/camera/list";
      const res = await fetch(url);
      const data = await res.json();

      btnCameraRefresh.classList.remove("spinning");

      if (!data.cameras || data.cameras.length === 0) {
        cameraListEl.innerHTML =
          '<div class="camera-list-empty">Tidak ada kamera terdeteksi</div>';
        updateCameraBadge(false, null);
        return;
      }

      cameraListEl.innerHTML = "";
      data.cameras.forEach((cam) => {
        const isActive = cam.index === data.active_index;
        const item = document.createElement("div");
        item.className = `camera-item${isActive ? " active" : ""}`;
        item.innerHTML = `
          <div class="camera-item-dot"></div>
          <div class="camera-item-info">
            <span class="camera-item-name">${cam.name}</span>
            <span class="camera-item-res">${cam.resolution}</span>
          </div>
          ${isActive ? '<span class="camera-item-badge">AKTIF</span>' : ""}
        `;
        item.addEventListener("click", () => switchCamera(cam.index));
        cameraListEl.appendChild(item);
      });

      updateCameraBadge(data.is_connected, data.active_index);
    } catch (_) {
      btnCameraRefresh.classList.remove("spinning");
      cameraListEl.innerHTML =
        '<div class="camera-list-empty">Gagal memuat daftar kamera</div>';
    }
  }
  let isSwitching = false;

  async function switchCamera(index) {
    isSwitching = true;
    cameraListEl.innerHTML =
      '<div class="camera-list-loading">Berpindah kamera…</div>';

    try {
      const res = await fetch(`/api/camera/switch/${index}`, {
        method: "POST",
      });
      const data = await res.json();

      if (data.success) {
        updateCameraBadge(data.is_connected, data.active_index);
      } else {
        await showModal("Gagal Ganti Kamera", data.message, false);
      }

      await loadCameraList();
    } catch (_) {
      await showModal("Kesalahan", "Gagal berpindah kamera.", false);
      await loadCameraList();
    } finally {
      isSwitching = false;
    }
  }

  function updateCameraBadge(isConnected, activeIndex) {
    if (isConnected && activeIndex !== null && activeIndex >= 0) {
      cameraActiveLabel.textContent = `Kamera ${activeIndex}`;
      connectionBadge.className = "badge badge--ok";
      connectionBadge.innerHTML =
        '<span class="badge-dot"></span><span>Live</span>';
    } else {
      cameraActiveLabel.textContent = "Tidak terhubung";
      connectionBadge.className = "badge badge--error";
      connectionBadge.innerHTML =
        '<span class="badge-dot"></span><span>Disconnected</span>';
    }
  }

  // Cek status kamera secara berkala (skip saat sedang switch)
  async function checkCameraHealth() {
    if (isSwitching) return;
    try {
      const res = await fetch("/api/camera/status");
      const data = await res.json();
      updateCameraBadge(data.is_connected, data.active_index);
    } catch (_) {}
  }

  setInterval(checkCameraHealth, 5000);

  // Auto-scan kamera saat halaman dimuat
  checkCameraHealth();
  loadCameraList();

  // --- Utilities ---

  function nmToRgb(nm) {
    let r = 0,
      g = 0,
      b = 0;
    if (nm >= 380 && nm < 440) {
      r = -(nm - 440) / (440 - 380);
      b = 1;
    } else if (nm >= 440 && nm < 490) {
      g = (nm - 440) / (490 - 440);
      b = 1;
    } else if (nm >= 490 && nm < 510) {
      g = 1;
      b = -(nm - 510) / (510 - 490);
    } else if (nm >= 510 && nm < 580) {
      r = (nm - 510) / (580 - 510);
      g = 1;
    } else if (nm >= 580 && nm < 645) {
      r = 1;
      g = -(nm - 645) / (645 - 580);
    } else if (nm >= 645 && nm <= 700) {
      r = 1;
    }

    let f = 1;
    if (nm >= 380 && nm < 420) f = 0.3 + (0.7 * (nm - 380)) / (420 - 380);
    else if (nm > 645 && nm <= 700) f = 0.3 + (0.7 * (700 - nm)) / (700 - 645);

    r = Math.round(255 * Math.pow(r * f, 0.8));
    g = Math.round(255 * Math.pow(g * f, 0.8));
    b = Math.round(255 * Math.pow(b * f, 0.8));
    return {
      r,
      g,
      b,
      hex: `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`,
    };
  }

  function nmToLabel(nm) {
    if (nm < 380) return "Ultraviolet";
    if (nm < 450) return "Violet";
    if (nm < 495) return "Biru";
    if (nm < 570) return "Hijau";
    if (nm < 590) return "Kuning";
    if (nm < 620) return "Jingga";
    if (nm <= 700) return "Merah";
    return "Inframerah";
  }

  // --- Sensor Polling ---

  async function pollSensor() {
    try {
      const res = await fetch("/api/data");
      if (!res.ok) return;
      const d = await res.json();

      const lux = d.intensity_lux ?? 0;
      const nm = d.wavelength ?? 0;

      luxValueEl.textContent = lux.toFixed(1);
      waveValueEl.textContent = nm.toFixed(1);
      luxBar.style.width = `${Math.min((lux / LUX_CEIL) * 100, 100)}%`;

      const pct = ((nm - SPECTRUM_MIN) / (SPECTRUM_MAX - SPECTRUM_MIN)) * 100;
      spectrumNeedle.style.left = `${Math.max(0, Math.min(pct, 100))}%`;

      const c = nmToRgb(nm);
      swatchBox.style.background = c.hex;
      swatchBox.style.borderColor = c.hex;
      swatchHex.textContent = c.hex.toUpperCase();
      swatchLabel.textContent = nmToLabel(nm);
      colorNameEl.textContent = `Spektrum: ${nmToLabel(nm)} (${nm.toFixed(0)} nm)`;
    } catch (_) {}
  }

  setInterval(pollSensor, POLL_MS);
  pollSensor();

  // --- Experiment State ---

  function updateControls(state) {
    const totalDone = state.total_done;

    expCounter.textContent = `${totalDone} / ${MAX_EXP}`;

    if (totalDone >= MAX_EXP && state.current === -1) {
      btnCapture.classList.add("hidden");
      expLabel.textContent = "Semua Percobaan Selesai";
      expHint.textContent = `Semua ${MAX_EXP} percobaan selesai. Tekan "Reset Semua" untuk mengulang.`;
    } else {
      btnCapture.classList.remove("hidden");
      const nextLabel = state.next_label || "Percobaan Berikutnya";
      if (state.current !== -1) {
        expLabel.textContent = "Ulangi Percobaan";
        btnCapture.innerHTML = `
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
                    Ambil Ulang Gambar`;
        expHint.textContent = `Siap mengulangi: ${nextLabel}`;
      } else {
        expLabel.textContent = "Kontrol Percobaan";
        btnCapture.innerHTML = `
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                    ${nextLabel}`;
        expHint.textContent =
          totalDone === 0
            ? "Tekan tombol di atas untuk mengambil gambar percobaan pertama."
            : `Lanjutkan ke: ${nextLabel}`;
      }
    }
  }

  // --- History Rendering ---

  function renderHistory(experiments) {
    if (!experiments || experiments.length === 0) {
      historySection.classList.add("hidden");
      return;
    }

    historySection.classList.remove("hidden");
    historyCount.textContent = `${experiments.length} selesai`;

    // Only re-render if count changed (avoid DOM thrashing)
    if (experiments.length === lastRenderedCount) return;
    lastRenderedCount = experiments.length;

    historyList.innerHTML = "";

    // Destroy old chart instances
    Object.values(chartInstances).forEach((c) => c.destroy());
    chartInstances = {};

    // Group experiments
    let currentGroup = "";

    experiments.forEach((exp, i) => {
      // Insert group separator
      if (exp.group !== currentGroup) {
        currentGroup = exp.group;
        const groupEl = document.createElement("div");
        groupEl.className = "history-group-title";
        groupEl.textContent = currentGroup;
        historyList.appendChild(groupEl);
      }

      const card = document.createElement("div");
      card.className = "history-card";
      card.style.animationDelay = `${i * 0.05}s`;

      // Calculate stats
      const samples = exp.samples || [];
      let avgLux = 0,
        avgWl = 0,
        maxLux = 0;
      if (samples.length > 0) {
        const sumLux = samples.reduce((s, x) => s + x.lux, 0);
        const sumWl = samples.reduce((s, x) => s + x.wl, 0);
        avgLux = sumLux / samples.length;
        avgWl = sumWl / samples.length;
        maxLux = Math.max(...samples.map((x) => x.lux));
      }

      const canvasId = `chart-history-${i}`;

      card.innerHTML = `
                <div class="history-card-header">
                    <h3>${exp.label}</h3>
                    <div style="display:flex;gap:8px;align-items:center">
                        <button class="btn btn--ghost btn-redo-trial" data-index="${exp.index}" style="padding:5px 12px;font-size:.72rem">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                            Ulangi
                        </button>
                        <button class="btn btn--ghost btn-delete-trial" data-index="${exp.index}" style="padding:5px 12px;font-size:.72rem;color:var(--c-danger)">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                            Hapus
                        </button>
                        <a href="/api/experiment/excel/${exp.index}" class="btn btn--ghost" style="padding:5px 12px;font-size:.72rem;text-decoration:none">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                            Export Excel
                        </a>
                        <span class="chip">${samples.length} sampel</span>
                    </div>
                </div>
                <div class="history-card-body">
                    <div class="history-image">
                        ${
                          exp.has_image
                            ? `<img src="/api/experiment/image/${exp.index}?t=${exp.updated_at}" alt="${exp.label}" loading="lazy" data-index="${exp.index}">
                               <a href="/api/experiment/image/${exp.index}?download=1" class="btn btn--ghost" style="padding:5px 8px;font-size:.72rem;margin-top:8px;text-decoration:none;justify-content:center;display:flex;width:100%" onclick="event.stopPropagation()">
                                   <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:4px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                                   Download Gambar
                               </a>`
                            : `<p class="hint">Gambar tidak tersedia</p>`
                        }
                    </div>
                    <div class="history-chart">
                        <canvas id="${canvasId}"></canvas>
                    </div>
                </div>
                <div class="history-stats">
                    <div class="stat">
                        <span class="stat-label">Avg. Intensitas</span>
                        <span class="stat-value">${avgLux.toFixed(1)} Lux</span>
                    </div>
                    <div class="stat">
                        <span class="stat-label">Max. Intensitas</span>
                        <span class="stat-value">${maxLux.toFixed(1)} Lux</span>
                    </div>
                    <div class="stat">
                        <span class="stat-label">Avg. λ</span>
                        <span class="stat-value">${avgWl.toFixed(1)} nm</span>
                    </div>
                </div>
            `;

      historyList.appendChild(card);

      // Draw chart after DOM insert
      requestAnimationFrame(() => drawHistoryChart(canvasId, samples));
    });
  }

  function drawHistoryChart(canvasId, samples) {
    const el = document.getElementById(canvasId);
    if (!el || samples.length === 0) return;

    const step = Math.max(1, Math.floor(samples.length / 150));
    const filtered = samples.filter((_, i) => i % step === 0);

    const ctx = el.getContext("2d");
    chartInstances[canvasId] = new Chart(ctx, {
      type: "line",
      data: {
        labels: filtered.map((s) => s.wl.toFixed(1)),
        datasets: [
          {
            label: "Intensitas (Lux)",
            data: filtered.map((s) => s.lux),
            borderColor: function(context) {
              const chart = context.chart;
              const {ctx, chartArea} = chart;
              if (!chartArea) return "#6e9eff";
              
              const width = chartArea.right - chartArea.left;
              if (width <= 0) return "#6e9eff";
              
              if (chart._borderGradient && chart._borderWidth === width) {
                return chart._borderGradient;
              }
              const minWl = filtered[0].wl;
              const maxWl = filtered[filtered.length - 1].wl;
              
              const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
              const steps = 20;
              for (let i = 0; i <= steps; i++) {
                 const wl = minWl + (maxWl - minWl) * (i / steps);
                 const rgb = nmToRgb(wl);
                 gradient.addColorStop(i / steps, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 1)`);
              }
              chart._borderGradient = gradient;
              chart._borderWidth = width;
              return gradient;
            },
            backgroundColor: function(context) {
              const chart = context.chart;
              const {ctx, chartArea} = chart;
              if (!chartArea) return "rgba(110,158,255,.06)";
              
              const width = chartArea.right - chartArea.left;
              if (width <= 0) return "rgba(110,158,255,.06)";
              
              if (chart._fillGradient && chart._fillWidth === width) {
                return chart._fillGradient;
              }
              const minWl = filtered[0].wl;
              const maxWl = filtered[filtered.length - 1].wl;
              
              const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
              const steps = 20;
              for (let i = 0; i <= steps; i++) {
                 const wl = minWl + (maxWl - minWl) * (i / steps);
                 const rgb = nmToRgb(wl);
                 gradient.addColorStop(i / steps, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.2)`);
              }
              chart._fillGradient = gradient;
              chart._fillWidth = width;
              return gradient;
            },
            borderWidth: 1.5,
            pointRadius: 0,
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        plugins: { legend: { display: false } },
        scales: {
          x: {
            title: {
              display: true,
              text: "Panjang Gelombang (nm)",
              color: "#8b8b92",
              font: { size: 10, family: "'Inter'" },
            },
            ticks: { color: "#5c5c63", font: { size: 9 }, maxTicksLimit: 7 },
            grid: { color: "rgba(255,255,255,.03)" },
          },
          y: {
            title: {
              display: true,
              text: "Intensitas (Lux)",
              color: "#8b8b92",
              font: { size: 10, family: "'Inter'" },
            },
            ticks: { color: "#5c5c63", font: { size: 9 } },
            grid: { color: "rgba(255,255,255,.03)" },
            beginAtZero: true,
          },
        },
      },
    });
  }

  // --- Transmittance ---

  const transSection = document.getElementById("transmittance-section");
  let transChart = null;
  let transRendered = false;

  async function fetchTransmittance() {
    try {
      const res = await fetch("/api/experiment/transmittance");
      if (!res.ok) return;
      const d = await res.json();
      if (!d.success) {
        transSection.classList.add("hidden");
        return;
      }
      if (transRendered) return;
      transRendered = true;
      renderTransmittance(d);
    } catch (_) {}
  }

  function renderTransmittance(data) {
    transSection.classList.remove("hidden");

    const trans = data.transmittance;

    const step = Math.max(1, Math.floor(trans.length / 200));
    const fTrans = trans.filter((_, i) => i % step === 0);

    if (transChart) transChart.destroy();
    const ctx = document.getElementById("chart-transmittance").getContext("2d");
    transChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: fTrans.map((p) => p.wl.toFixed(1)),
        datasets: [
          {
            label: "Transmitansi (%T)",
            data: fTrans.map((p) => p.T),
            borderColor: function(context) {
              const chart = context.chart;
              const {ctx, chartArea} = chart;
              if (!chartArea) return "#34c759";
              
              const width = chartArea.right - chartArea.left;
              if (width <= 0) return "#34c759";
              
              if (chart._borderGradient && chart._borderWidth === width) {
                return chart._borderGradient;
              }
              const minWl = fTrans[0].wl;
              const maxWl = fTrans[fTrans.length - 1].wl;
              
              const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
              const steps = 20;
              for (let i = 0; i <= steps; i++) {
                 const wl = minWl + (maxWl - minWl) * (i / steps);
                 const rgb = nmToRgb(wl);
                 gradient.addColorStop(i / steps, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 1)`);
              }
              chart._borderGradient = gradient;
              chart._borderWidth = width;
              return gradient;
            },
            backgroundColor: function(context) {
              const chart = context.chart;
              const {ctx, chartArea} = chart;
              if (!chartArea) return "rgba(52,199,89,.06)";
              
              const width = chartArea.right - chartArea.left;
              if (width <= 0) return "rgba(52,199,89,.06)";
              
              if (chart._fillGradient && chart._fillWidth === width) {
                return chart._fillGradient;
              }
              const minWl = fTrans[0].wl;
              const maxWl = fTrans[fTrans.length - 1].wl;
              
              const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
              const steps = 20;
              for (let i = 0; i <= steps; i++) {
                 const wl = minWl + (maxWl - minWl) * (i / steps);
                 const rgb = nmToRgb(wl);
                 gradient.addColorStop(i / steps, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.2)`);
              }
              chart._fillGradient = gradient;
              chart._fillWidth = width;
              return gradient;
            },
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 400 },
        plugins: { legend: { display: false } },
        scales: {
          x: {
            title: {
              display: true,
              text: "Panjang Gelombang (nm)",
              color: "#8b8b92",
              font: { size: 11 },
            },
            ticks: { color: "#5c5c63", font: { size: 9 }, maxTicksLimit: 8 },
            grid: { color: "rgba(255,255,255,.03)" },
          },
          y: {
            title: {
              display: true,
              text: "Transmitansi (%T)",
              color: "#8b8b92",
              font: { size: 11 },
            },
            ticks: { color: "#5c5c63", font: { size: 9 } },
            grid: { color: "rgba(255,255,255,.03)" },
            beginAtZero: true,
            max: 100,
          },
        },
      },
    });

    const avgT = trans.reduce((s, p) => s + p.T, 0) / trans.length;
    const maxT = Math.max(...trans.map((p) => p.T));
    const minT = Math.min(...trans.map((p) => p.T));
    document.getElementById("stats-transmittance").innerHTML = `
            <div class="stat"><span class="stat-label">Avg. T</span><span class="stat-value">${avgT.toFixed(2)}%</span></div>
            <div class="stat"><span class="stat-label">Max. T</span><span class="stat-value">${maxT.toFixed(2)}%</span></div>
            <div class="stat"><span class="stat-label">Min. T</span><span class="stat-value">${minT.toFixed(2)}%</span></div>
        `;

    transSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // --- API Calls ---

  async function fetchStatus() {
    try {
      const res = await fetch("/api/experiment/status");
      if (!res.ok) return;
      const state = await res.json();
      updateControls(state);
      renderHistory(state.experiments.filter((e) => e.sample_count > 0));

      if (state.total_done >= 9 && !state.recording) {
        fetchTransmittance();
      } else {
        transSection.classList.add("hidden");
        transRendered = false;
      }
    } catch (_) {}
  }

  btnCapture.addEventListener("click", async () => {
    btnCapture.disabled = true;
    btnCapture.classList.add("btn--loading");
    try {
      const res = await fetch("/api/experiment/capture", { method: "POST" });
      const d = await res.json();
      if (d.success) {
        await showModal("Berhasil", d.message, false);
      } else {
        await showModal("Pemberitahuan", d.message, false);
      }
      lastRenderedCount = 0;
      await fetchStatus();
    } finally {
      btnCapture.disabled = false;
      btnCapture.classList.remove("btn--loading");
    }
  });

  btnCalibrate.addEventListener("click", async () => {
    const confirmed = await showModal(
      "Konfirmasi Kalibrasi",
      "Pastikan lensa/sensor kamera sudah ditutup rapat agar tidak ada cahaya masuk. Apakah Anda yakin ingin melanjutkan kalibrasi gelap?",
      true,
      "Ya, Kalibrasi",
      "Batal",
    );
    if (!confirmed) return;

    btnCalibrate.disabled = true;
    try {
      const res = await fetch("/api/experiment/calibrate_dark", {
        method: "POST",
      });
      const d = await res.json();
      if (d.success) {
        await showModal("Kalibrasi Gelap", d.message, false);
      } else {
        await showModal("Kalibrasi Gelap", "Gagal melakukan kalibrasi.", false);
      }
      await fetchStatus();
    } catch (_) {
      await showModal(
        "Kesalahan Koneksi",
        "Terjadi kesalahan koneksi saat kalibrasi.",
        false,
      );
    } finally {
      btnCalibrate.disabled = false;
    }
  });

  btnReset.addEventListener("click", async () => {
    const confirmed = await showModal(
      "Konfirmasi Reset",
      "Reset semua percobaan? Data dan gambar akan dihapus.",
      true,
      "Ya, Reset",
      "Batal",
    );
    if (!confirmed) return;
    await fetch("/api/experiment/reset", { method: "POST" });
    Object.values(chartInstances).forEach((c) => c.destroy());
    chartInstances = {};
    historyList.innerHTML = "";
    historySection.classList.add("hidden");
    transSection.classList.add("hidden");
    if (transChart) {
      transChart.destroy();
      transChart = null;
    }
    transRendered = false;
    lastRenderedCount = 0;
    await fetchStatus();
  });

  historyList.addEventListener("click", async (e) => {
    const redoBtn = e.target.closest(".btn-redo-trial");
    const deleteBtn = e.target.closest(".btn-delete-trial");

    if (redoBtn) {
      const idx = parseInt(redoBtn.getAttribute("data-index"));
      const confirmed = await showModal(
        "Ulangi Percobaan",
        `Apakah Anda yakin ingin mengulang kembali Percobaan ${idx + 1}? Gambar dan data sebelumnya untuk ulangan ini akan dihapus.`,
        true,
        "Ya, Ulangi",
        "Batal",
      );
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/experiment/redo/${idx}`, {
          method: "POST",
        });
        const d = await res.json();
        if (d.success) {
          await showModal("Sukses", d.message, false);
        } else {
          await showModal("Gagal", d.message, false);
        }
        lastRenderedCount = 0; // force re-render
        await fetchStatus();
      } catch (_) {
        await showModal("Kesalahan", "Terjadi kesalahan koneksi.", false);
      }
    }

    if (deleteBtn) {
      const idx = parseInt(deleteBtn.getAttribute("data-index"));
      const confirmed = await showModal(
        "Hapus Percobaan",
        `Apakah Anda yakin ingin menghapus data Percobaan ${idx + 1}?`,
        true,
        "Ya, Hapus",
        "Batal",
      );
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/experiment/delete/${idx}`, {
          method: "POST",
        });
        const d = await res.json();
        if (d.success) {
          await showModal("Sukses", d.message, false);
        } else {
          await showModal("Gagal", d.message, false);
        }
        lastRenderedCount = 0; // force re-render
        await fetchStatus();
      } catch (_) {
        await showModal("Kesalahan", "Terjadi kesalahan koneksi.", false);
      }
    }
  });
  // --- Image Lightbox ---

  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxClose = document.getElementById("lightbox-close");
  const lightboxDownload = document.getElementById("lightbox-download");
  const lightboxContent = document.querySelector(".lightbox-content");

  function openLightbox(src, index) {
    lightboxImg.src = src;
    if (lightboxDownload) {
      lightboxDownload.href = `/api/experiment/image/${index}?download=1`;
    }
    lightbox.classList.remove("hidden");
    lightbox.offsetHeight; // force reflow
    lightbox.classList.add("lightbox--active");
  }

  function closeLightbox() {
    lightbox.classList.remove("lightbox--active");
    setTimeout(() => {
      lightbox.classList.add("hidden");
      lightboxImg.src = "";
      if (lightboxDownload) {
        lightboxDownload.href = "#";
      }
    }, 250);
  }

  lightboxClose.addEventListener("click", (e) => {
    e.stopPropagation();
    closeLightbox();
  });
  lightbox.addEventListener("click", closeLightbox);

  if (lightboxContent) {
    lightboxContent.addEventListener("click", (e) => e.stopPropagation());
  }
  if (lightboxDownload) {
    lightboxDownload.addEventListener("click", (e) => e.stopPropagation());
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !lightbox.classList.contains("hidden")) {
      closeLightbox();
    }
  });

  historyList.addEventListener("click", (e) => {
    const img = e.target.closest(".history-image img");
    if (img) {
      const idx = img.getAttribute("data-index");
      openLightbox(img.src, idx);
    }
  });

  fetchStatus();
  setInterval(fetchStatus, 2000);
})();
