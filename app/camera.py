import os
import cv2
import state
import config


# Inisialisasi webcam capture global
cap = cv2.VideoCapture(1)


def get_cap():
    return cap


def release_camera():
    """Merilis resource webcam capture."""
    global cap
    if cap is not None:
        cap.release()
        cap = None


def capture_image(image_path):
    """Mengambil satu frame dari kamera dan menyimpan sebagai gambar."""
    if cap is None or not cap.isOpened():
        return False

    ok, frame = cap.read()
    if not ok:
        return False

    roi = frame
    if roi.size > 0:
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

        # Hitung intensitas per kolom ROI -> spektrum
        col_brightness = hsv[:, :, 2].mean(axis=0).astype(float)

        return {
            "frame": frame,
            "spectrum": col_brightness.copy(),
            "saved": cv2.imwrite(image_path, frame),
        }

    return None


def generate_frames():
    """Generator MJPEG frames + hitung data sensor real-time."""
    while True:
        if cap is None or not cap.isOpened():
            break

        ok, frame = cap.read()
        if not ok:
            continue

        # Gunakan seluruh frame sebagai ROI (tanpa fokus box/crop)
        roi = frame

        if roi.size > 0:
            hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
            avg_h = float(hsv[:, :, 0].mean())
            avg_v = float(hsv[:, :, 2].mean())

            raw_lux = (avg_v / 255.0) * 1000
            state.raw_lux = raw_lux

            # Kurangi dengan offset kalibrasi gelap
            lux = max(0.0, raw_lux - state.dark_lux_offset)

            # Jika intensitas mendekati 0, set panjang gelombang ke 0 juga
            if lux <= 0.01:
                wl = 0.0
                lux = 0.0
            else:
                wl = 650 - (avg_h / 150.0) * 250 if avg_h <= 150 else 650.0

            state.sensor_data["intensity_lux"] = round(lux, 2)
            state.sensor_data["wavelength"] = round(wl, 2)

        _, buf = cv2.imencode(".jpg", frame)
        yield (b"--frame\r\n"
               b"Content-Type: image/jpeg\r\n\r\n" + buf.tobytes() + b"\r\n")
