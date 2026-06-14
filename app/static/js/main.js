(() => {
    "use strict";

    // --- DOM Refs ---
    const luxValueEl     = document.getElementById("lux-value");
    const waveValueEl    = document.getElementById("wave-value");
    const luxBar         = document.getElementById("lux-bar");
    const spectrumNeedle = document.getElementById("spectrum-needle");
    const colorNameEl    = document.getElementById("color-name");
    const swatchBox      = document.getElementById("swatch-box");
    const swatchHex      = document.getElementById("swatch-hex");
    const swatchLabel    = document.getElementById("swatch-label");

    const btnStart       = document.getElementById("btn-start");
    const btnStop        = document.getElementById("btn-stop");
    const btnCalibrate   = document.getElementById("btn-calibrate");
    const btnReset       = document.getElementById("btn-reset");
    const expCounter     = document.getElementById("exp-counter");
    const expLabel       = document.getElementById("exp-label");
    const expHint        = document.getElementById("experiment-hint");
    const recIndicator   = document.getElementById("rec-indicator");

    const historySection = document.getElementById("history-section");
    const historyList    = document.getElementById("history-list");
    const historyCount   = document.getElementById("history-count");

    // --- Custom Modal Refs & Helpers ---
    const customModal     = document.getElementById("custom-modal");
    const modalTitle      = document.getElementById("modal-title");
    const modalMessage    = document.getElementById("modal-message");
    const modalBtnCancel  = document.getElementById("modal-btn-cancel");
    const modalBtnOk      = document.getElementById("modal-btn-ok");
    const modalClose      = document.getElementById("modal-close");

    let modalResolve = null;

    function showModal(title, message, isConfirm = false, okText = "OK", cancelText = "Batal") {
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

    const POLL_MS       = 400;
    const LUX_CEIL      = 1000;
    const SPECTRUM_MIN  = 380;
    const SPECTRUM_MAX  = 700;
    const MAX_EXP       = 9;

    let chartInstances = {};
    let lastRenderedCount = 0;

    // --- Utilities ---

    function nmToRgb(nm) {
        let r = 0, g = 0, b = 0;
        if      (nm >= 380 && nm < 440) { r = -(nm-440)/(440-380); b = 1; }
        else if (nm >= 440 && nm < 490) { g = (nm-440)/(490-440);  b = 1; }
        else if (nm >= 490 && nm < 510) { g = 1; b = -(nm-510)/(510-490); }
        else if (nm >= 510 && nm < 580) { r = (nm-510)/(580-510); g = 1; }
        else if (nm >= 580 && nm < 645) { r = 1; g = -(nm-645)/(645-580); }
        else if (nm >= 645 && nm <= 700){ r = 1; }

        let f = 1;
        if      (nm >= 380 && nm < 420) f = .3 + .7*(nm-380)/(420-380);
        else if (nm > 645 && nm <= 700) f = .3 + .7*(700-nm)/(700-645);

        r = Math.round(255 * Math.pow(r*f, .8));
        g = Math.round(255 * Math.pow(g*f, .8));
        b = Math.round(255 * Math.pow(b*f, .8));
        return { r, g, b, hex: `#${((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1)}` };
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
            const nm  = d.wavelength ?? 0;

            luxValueEl.textContent  = lux.toFixed(1);
            waveValueEl.textContent = nm.toFixed(1);
            luxBar.style.width = `${Math.min((lux/LUX_CEIL)*100, 100)}%`;

            const pct = ((nm - SPECTRUM_MIN) / (SPECTRUM_MAX - SPECTRUM_MIN)) * 100;
            spectrumNeedle.style.left = `${Math.max(0, Math.min(pct, 100))}%`;

            const c = nmToRgb(nm);
            swatchBox.style.background  = c.hex;
            swatchBox.style.borderColor = c.hex;
            swatchHex.textContent  = c.hex.toUpperCase();
            swatchLabel.textContent = nmToLabel(nm);
            colorNameEl.textContent = `Spektrum: ${nmToLabel(nm)} (${nm.toFixed(0)} nm)`;
        } catch (_) {}
    }

    setInterval(pollSensor, POLL_MS);
    pollSensor();

    // --- Experiment State ---

    function updateControls(state) {
        const totalDone = state.total_done;
        const isRecording = state.recording;

        expCounter.textContent = `${totalDone} / ${MAX_EXP}`;

        if (isRecording) {
            const currentExp = state.experiments[state.current];
            expLabel.textContent = currentExp ? currentExp.label : "Merekam…";
            btnStart.classList.add("hidden");
            btnStop.classList.remove("hidden");
            recIndicator.classList.remove("hidden");
            expHint.textContent = "Sedang merekam… Tekan Stop untuk menghentikan.";
        } else {
            btnStop.classList.add("hidden");
            recIndicator.classList.add("hidden");

            if (totalDone >= MAX_EXP && state.current === -1) {
                btnStart.classList.add("hidden");
                expLabel.textContent = "Semua Percobaan Selesai";
                expHint.textContent = `Semua ${MAX_EXP} percobaan selesai. Tekan "Reset Semua" untuk mengulang.`;
            } else {
                btnStart.classList.remove("hidden");
                const nextLabel = state.next_label || "Percobaan Berikutnya";
                if (state.current !== -1) {
                    expLabel.textContent = "Ulangi Percobaan";
                    btnStart.innerHTML = `
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                        Mulai Ulang`;
                    expHint.textContent = `Siap mengulangi: ${nextLabel}`;
                } else {
                    expLabel.textContent = "Kontrol Percobaan";
                    btnStart.innerHTML = `
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                        ${nextLabel}`;
                    expHint.textContent = totalDone === 0
                        ? "Tekan tombol di atas untuk memulai percobaan pertama."
                        : `Lanjutkan ke: ${nextLabel}`;
                }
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
        Object.values(chartInstances).forEach(c => c.destroy());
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
            let avgLux = 0, avgWl = 0, maxLux = 0;
            if (samples.length > 0) {
                const sumLux = samples.reduce((s, x) => s + x.lux, 0);
                const sumWl  = samples.reduce((s, x) => s + x.wl, 0);
                avgLux = sumLux / samples.length;
                avgWl  = sumWl / samples.length;
                maxLux = Math.max(...samples.map(x => x.lux));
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
                    <div class="history-video">
                        ${exp.has_video
                            ? `<video controls preload="metadata" src="/api/experiment/video/${exp.index}?t=${exp.updated_at}"></video>`
                            : `<p class="hint">Video tidak tersedia</p>`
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
                    <div class="stat">
                        <span class="stat-label">Durasi</span>
                        <span class="stat-value">${exp.duration || 0} dtk</span>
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
                labels: filtered.map(s => s.wl.toFixed(1)),
                datasets: [{
                    label: "Intensitas (Lux)",
                    data: filtered.map(s => s.lux),
                    borderColor: "#6e9eff",
                    backgroundColor: "rgba(110,158,255,.06)",
                    borderWidth: 1.5,
                    pointRadius: 0,
                    tension: 0.3,
                    fill: true,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 300 },
                plugins: { legend: { display: false } },
                scales: {
                    x: {
                        title: { display: true, text: "Panjang Gelombang (nm)", color: "#8b8b92", font: { size: 10, family: "'Inter'" } },
                        ticks: { color: "#5c5c63", font: { size: 9 }, maxTicksLimit: 7 },
                        grid: { color: "rgba(255,255,255,.03)" },
                    },
                    y: {
                        title: { display: true, text: "Intensitas (Lux)", color: "#8b8b92", font: { size: 10, family: "'Inter'" } },
                        ticks: { color: "#5c5c63", font: { size: 9 } },
                        grid: { color: "rgba(255,255,255,.03)" },
                        beginAtZero: true,
                    }
                }
            }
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
                labels: fTrans.map(p => p.wl.toFixed(1)),
                datasets: [{
                    label: "Transmitansi (%T)",
                    data: fTrans.map(p => p.T),
                    borderColor: "#34c759",
                    backgroundColor: "rgba(52,199,89,.06)",
                    borderWidth: 2,
                    pointRadius: 0,
                    tension: 0.3,
                    fill: true,
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                animation: { duration: 400 },
                plugins: { legend: { display: false } },
                scales: {
                    x: {
                        title: { display: true, text: "Panjang Gelombang (nm)", color: "#8b8b92", font: { size: 11 } },
                        ticks: { color: "#5c5c63", font: { size: 9 }, maxTicksLimit: 8 },
                        grid: { color: "rgba(255,255,255,.03)" },
                    },
                    y: {
                        title: { display: true, text: "Transmitansi (%T)", color: "#8b8b92", font: { size: 11 } },
                        ticks: { color: "#5c5c63", font: { size: 9 } },
                        grid: { color: "rgba(255,255,255,.03)" },
                        beginAtZero: true, max: 100,
                    }
                }
            }
        });

        const avgT = trans.reduce((s, p) => s + p.T, 0) / trans.length;
        const maxT = Math.max(...trans.map(p => p.T));
        const minT = Math.min(...trans.map(p => p.T));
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
            renderHistory(state.experiments.filter(e => e.sample_count > 0));

            if (state.total_done >= 9 && !state.recording) {
                fetchTransmittance();
            } else {
                transSection.classList.add("hidden");
                transRendered = false;
            }
        } catch (_) {}
    }

    btnStart.addEventListener("click", async () => {
        btnStart.disabled = true;
        try {
            const res = await fetch("/api/experiment/start", { method: "POST" });
            const d = await res.json();
            if (!d.success) {
                await showModal("Pemberitahuan", d.message, false);
            }
            await fetchStatus();
        } finally { btnStart.disabled = false; }
    });

    btnStop.addEventListener("click", async () => {
        btnStop.disabled = true;
        try {
            const res = await fetch("/api/experiment/stop", { method: "POST" });
            const d = await res.json();
            if (!d.success) {
                await showModal("Pemberitahuan", d.message, false);
            }
            lastRenderedCount = 0;
            await fetchStatus();
        } finally { btnStop.disabled = false; }
    });

    btnCalibrate.addEventListener("click", async () => {
        const confirmed = await showModal(
            "Konfirmasi Kalibrasi",
            "Pastikan lensa/sensor kamera sudah ditutup rapat agar tidak ada cahaya masuk. Apakah Anda yakin ingin melanjutkan kalibrasi gelap?",
            true,
            "Ya, Kalibrasi",
            "Batal"
        );
        if (!confirmed) return;

        btnCalibrate.disabled = true;
        try {
            const res = await fetch("/api/experiment/calibrate_dark", { method: "POST" });
            const d = await res.json();
            if (d.success) {
                await showModal("Kalibrasi Gelap", d.message, false);
            } else {
                await showModal("Kalibrasi Gelap", "Gagal melakukan kalibrasi.", false);
            }
            await fetchStatus();
        } catch (_) {
            await showModal("Kesalahan Koneksi", "Terjadi kesalahan koneksi saat kalibrasi.", false);
        } finally {
            btnCalibrate.disabled = false;
        }
    });

    btnReset.addEventListener("click", async () => {
        const confirmed = await showModal(
            "Konfirmasi Reset",
            "Reset semua percobaan? Data dan video akan dihapus.",
            true,
            "Ya, Reset",
            "Batal"
        );
        if (!confirmed) return;
        await fetch("/api/experiment/reset", { method: "POST" });
        Object.values(chartInstances).forEach(c => c.destroy());
        chartInstances = {};
        historyList.innerHTML = "";
        historySection.classList.add("hidden");
        transSection.classList.add("hidden");
        if (transChart) { transChart.destroy(); transChart = null; }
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
                `Apakah Anda yakin ingin mengulang kembali Percobaan ${idx + 1}? Video dan data sebelumnya untuk ulangan ini akan dihapus.`,
                true,
                "Ya, Ulangi",
                "Batal"
            );
            if (!confirmed) return;

            try {
                const res = await fetch(`/api/experiment/redo/${idx}`, { method: "POST" });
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
                "Batal"
            );
            if (!confirmed) return;

            try {
                const res = await fetch(`/api/experiment/delete/${idx}`, { method: "POST" });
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

    fetchStatus();
    setInterval(fetchStatus, 2000);
})();
