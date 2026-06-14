import os
import shutil
import time
import subprocess
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, StreamingResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.responses import Response
import uvicorn

import config
import state
import camera
import exporter

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = FastAPI(title="Webcam Spectrophotometer")

app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")
templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))


@app.on_event("shutdown")
def shutdown_event():
    """Menghentikan dan merilis kamera saat aplikasi shutdown."""
    camera.release_camera()


# --- Routes ---

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse(request=request, name="index.html")


@app.get("/video_feed")
def video_feed():
    return StreamingResponse(
        camera.generate_frames(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.get("/api/data")
def api_data():
    return state.sensor_data


@app.get("/api/experiment/status")
def experiment_status():
    exps = []
    for i, exp in enumerate(state.experiment_state["experiments"]):
        group_name, trial_num = state.get_experiment_group_info(i)
        spectrum = state.build_spectrum(exp)

        duration = 0
        if exp.get("end_time") and exp.get("start_time"):
            duration = exp["end_time"] - exp["start_time"]

        exps.append({
            "index": i,
            "label": state.get_experiment_label(i),
            "group": group_name,
            "trial": trial_num,
            "sample_count": len(spectrum),
            "samples": spectrum,
            "has_video": exp.get("video_path") is not None,
            "duration": round(duration, 1),
            "updated_at": exp.get("end_time") or 0,
        })

    current_idx = state.experiment_state["current"]
    if current_idx != -1:
        next_idx = current_idx
    else:
        # Cari index pertama yang kosong/belum selesai
        next_idx = -1
        for i, exp in enumerate(state.experiment_state["experiments"]):
            if exp["frame_count"] == 0:
                next_idx = i
                break
        if next_idx == -1:
            next_idx = len(state.experiment_state["experiments"])

    next_label = state.get_experiment_label(next_idx) if next_idx < config.MAX_EXPERIMENTS else None
    total_done = sum(1 for exp in state.experiment_state["experiments"] if exp["frame_count"] > 0)

    return {
        "recording": state.experiment_state["recording"],
        "current": state.experiment_state["current"],
        "max": config.MAX_EXPERIMENTS,
        "total_done": total_done,
        "next_label": next_label,
        "groups": [g["name"] for g in config.EXPERIMENT_GROUPS],
        "experiments": exps,
    }


@app.post("/api/experiment/start")
def experiment_start():
    if state.experiment_state["recording"]:
        return {"success": False, "message": "Sudah sedang merekam."}

    idx = state.experiment_state["current"]
    if idx == -1:
        # Cari index pertama yang kosong/belum selesai
        for i, exp in enumerate(state.experiment_state["experiments"]):
            if exp["frame_count"] == 0:
                idx = i
                break
        if idx == -1:
            idx = len(state.experiment_state["experiments"])

    if idx >= config.MAX_EXPERIMENTS:
        return {"success": False, "message": f"Sudah mencapai batas {config.MAX_EXPERIMENTS} percobaan."}

    state.experiment_state["current"] = idx
    label = state.get_experiment_label(idx)

    # Jika index ini baru, append
    if idx >= len(state.experiment_state["experiments"]):
        state.experiment_state["experiments"].append({
            "spectrum_accum": None,
            "frame_count": 0,
            "video_path": None,
            "label": label,
            "start_time": time.time(),
            "end_time": None,
        })
    else:
        # Jika mengulang yang sudah ada, bersihkan datanya terlebih dahulu
        exp = state.experiment_state["experiments"][idx]
        vp = exp.get("video_path")
        if vp and os.path.exists(vp):
            try:
                os.remove(vp)
            except OSError:
                pass
        exp["spectrum_accum"] = None
        exp["frame_count"] = 0
        exp["video_path"] = None
        exp["start_time"] = time.time()
        exp["end_time"] = None

    video_path = os.path.join(config.VIDEO_DIR, f"percobaan_{idx + 1}_raw.avi")
    camera.start_recording(video_path)
    state.experiment_state["experiments"][idx]["video_path"] = video_path

    return {"success": True, "message": f"{label} dimulai.", "experiment_index": idx}


@app.post("/api/experiment/stop")
def experiment_stop():
    if not state.experiment_state["recording"]:
        return {"success": False, "message": "Tidak ada percobaan yang sedang berjalan."}

    camera.stop_recording()

    idx = state.experiment_state["current"]
    label = state.get_experiment_label(idx)
    state.experiment_state["experiments"][idx]["end_time"] = time.time()

    # Konversi AVI -> MP4 (H.264) agar bisa diputar di browser
    raw_path = state.experiment_state["experiments"][idx].get("video_path")
    if raw_path and os.path.exists(raw_path):
        mp4_path = raw_path.replace("_raw.avi", ".mp4")
        try:
            subprocess.run([
                config.FFMPEG_PATH, "-y",
                "-i", raw_path,
                "-c:v", "libx264",
                "-preset", "ultrafast",
                "-pix_fmt", "yuv420p",
                mp4_path,
            ], check=True, capture_output=True)
            state.experiment_state["experiments"][idx]["video_path"] = mp4_path
            os.remove(raw_path)
        except Exception as e:
            print(f"[VIDEO] Gagal konversi ke MP4: {e}")

    state.experiment_state["current"] = -1

    return {"success": True, "message": f"{label} selesai.", "experiment_index": idx}


@app.post("/api/experiment/reset")
def experiment_reset():
    camera.stop_recording()

    # Hapus folder recordings beserta isinya
    if os.path.exists(config.VIDEO_DIR):
        try:
            shutil.rmtree(config.VIDEO_DIR)
        except OSError:
            pass
    
    # Buat kembali folder recordings kosong
    os.makedirs(config.VIDEO_DIR, exist_ok=True)

    state.reset_experiments()

    return {"success": True, "message": "Semua percobaan telah direset."}


@app.post("/api/experiment/calibrate_dark")
def experiment_calibrate_dark():
    state.dark_lux_offset = state.raw_lux
    return {
        "success": True,
        "message": f"Kalibrasi gelap berhasil. Offset: {round(state.dark_lux_offset, 2)} Lux.",
        "offset": state.dark_lux_offset
    }


@app.post("/api/experiment/redo/{index}")
def experiment_redo(index: int):
    if state.experiment_state["recording"]:
        return {"success": False, "message": "Tidak bisa mengulang saat sedang merekam."}
    if index < 0 or index >= len(state.experiment_state["experiments"]):
        return {"success": False, "message": "Index tidak valid."}

    state.experiment_state["current"] = index

    exp = state.experiment_state["experiments"][index]
    vp = exp.get("video_path")
    if vp and os.path.exists(vp):
        try:
            os.remove(vp)
        except OSError:
            pass
    exp["spectrum_accum"] = None
    exp["frame_count"] = 0
    exp["video_path"] = None
    exp["start_time"] = None
    exp["end_time"] = None

    return {"success": True, "message": f"Siap mengulangi {state.get_experiment_label(index)}."}


@app.post("/api/experiment/delete/{index}")
def experiment_delete(index: int):
    if state.experiment_state["recording"]:
        return {"success": False, "message": "Tidak bisa menghapus saat sedang merekam."}
    if index < 0 or index >= len(state.experiment_state["experiments"]):
        return {"success": False, "message": "Index tidak valid."}

    exp = state.experiment_state["experiments"][index]
    vp = exp.get("video_path")
    if vp and os.path.exists(vp):
        try:
            os.remove(vp)
        except OSError:
            pass

    if index == len(state.experiment_state["experiments"]) - 1:
        state.experiment_state["experiments"].pop()
        # Hapus juga semua element kosong yang berada di ujung
        while state.experiment_state["experiments"] and state.experiment_state["experiments"][-1]["frame_count"] == 0:
            state.experiment_state["experiments"].pop()
    else:
        exp["spectrum_accum"] = None
        exp["frame_count"] = 0
        exp["video_path"] = None
        exp["start_time"] = None
        exp["end_time"] = None

    state.experiment_state["current"] = -1

    return {"success": True, "message": "Percobaan berhasil dihapus."}


@app.get("/api/experiment/video/{index}")
def experiment_video(index: int):
    if index < 0 or index >= len(state.experiment_state["experiments"]):
        return {"success": False, "message": "Index tidak valid."}
    vp = state.experiment_state["experiments"][index].get("video_path")
    if vp and os.path.exists(vp):
        return FileResponse(vp, media_type="video/mp4")
    return {"success": False, "message": "File video tidak ditemukan."}


@app.get("/api/experiment/excel/{index}")
def experiment_excel(index: int):
    """Export data spektrum percobaan ke file Excel."""
    if index < 0 or index >= len(state.experiment_state["experiments"]):
        return {"success": False, "message": "Index tidak valid."}

    exp = state.experiment_state["experiments"][index]
    spectrum = state.build_spectrum(exp)
    if not spectrum:
        return {"success": False, "message": "Belum ada data spektrum."}

    label = state.get_experiment_label(index)
    duration = 0
    if exp.get("end_time") and exp.get("start_time"):
        duration = exp["end_time"] - exp["start_time"]

    buf = exporter.export_experiment_excel(label, duration, spectrum)

    safe_name = label.replace(" ", "_").replace("\u2014", "-").replace("(", "").replace(")", "")
    filename = f"{safe_name}.xlsx"

    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/experiment/transmittance")
def experiment_transmittance():
    result = state.compute_transmittance()
    if result is None:
        return {"success": False, "message": "Belum semua 9 percobaan selesai."}
    return {"success": True, **result}


@app.get("/api/experiment/transmittance/excel")
def experiment_transmittance_excel():
    """Export hasil transmitansi dan absorbansi ke Excel."""
    result = state.compute_transmittance()
    if result is None:
        return {"success": False, "message": "Belum semua 9 percobaan selesai."}

    buf = exporter.export_transmittance_excel(result)

    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Hasil_Transmitansi_Absorbansi.xlsx"'},
    )


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
