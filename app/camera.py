import cv2
import threading
import state

# Inisialisasi webcam capture global
cap = cv2.VideoCapture(1)
video_writer = None
video_lock = threading.Lock()


def get_cap():
    return cap


def release_camera():
    """Merilis resource webcam capture."""
    global cap
    if cap is not None:
        cap.release()
        cap = None


def start_recording(video_path):
    """Memulai perekaman video percobaan."""
    global video_writer
    fourcc = cv2.VideoWriter_fourcc(*"MJPG")
    fps = cap.get(cv2.CAP_PROP_FPS) or 20
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480

    with video_lock:
        video_writer = cv2.VideoWriter(video_path, fourcc, fps, (w, h))
        state.experiment_state["recording"] = True


def stop_recording():
    """Menghentikan perekaman video percobaan."""
    global video_writer
    with video_lock:
        state.experiment_state["recording"] = False
        if video_writer is not None:
            video_writer.release()
            video_writer = None


def generate_frames():
    """Generator MJPEG frames + hitung data sensor + akumulasi spektrum per kolom."""
    global video_writer
    while True:
        if cap is None or not cap.isOpened():
            break

        ok, frame = cap.read()
        if not ok:
            continue

        h, w, _ = frame.shape
        cx, cy = w // 2, h // 2
        half = 100

        y1, y2 = max(0, cy - half), min(h, cy + half)
        x1, x2 = max(0, cx - half), min(w, cx + half)

        roi = frame[y1:y2, x1:x2]

        if roi.size > 0:
            hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
            avg_h = float(hsv[:, :, 0].mean())
            avg_v = float(hsv[:, :, 2].mean())

            lux = (avg_v / 255.0) * 1000
            wl = 650 - (avg_h / 150.0) * 250 if avg_h <= 150 else 650.0

            state.sensor_data["intensity_lux"] = round(lux, 2)
            state.sensor_data["wavelength"] = round(wl, 2)

        with video_lock:
            if state.experiment_state["recording"] and video_writer is not None:
                video_writer.write(frame)
                idx = state.experiment_state["current"]
                if 0 <= idx < len(state.experiment_state["experiments"]):
                    exp = state.experiment_state["experiments"][idx]

                    # Hitung intensitas per kolom ROI -> spektrum
                    hsv_roi = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
                    col_brightness = hsv_roi[:, :, 2].mean(axis=0).astype(float)

                    if exp["spectrum_accum"] is None:
                        exp["spectrum_accum"] = col_brightness.copy()
                    else:
                        exp["spectrum_accum"] += col_brightness
                    exp["frame_count"] += 1

        _, buf = cv2.imencode(".jpg", frame)
        yield (b"--frame\r\n"
               b"Content-Type: image/jpeg\r\n\r\n" + buf.tobytes() + b"\r\n")
