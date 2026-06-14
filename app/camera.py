import os
import numpy as np
import cv2
import state
import config


# --- State EMA (Exponential Moving Average) ---
_ema_lux = 0.0
_ema_wl = 0.0
_ema_initialized = False


# --- Inisialisasi Webcam ---

cap = cv2.VideoCapture(1)


def _lock_camera_settings(capture):
    """Mengunci auto-exposure, auto-gain, dan auto-WB webcam (best-effort)."""
    try:
        capture.set(cv2.CAP_PROP_AUTO_EXPOSURE, 1)
        capture.set(cv2.CAP_PROP_AUTO_WB, 0)
        capture.set(cv2.CAP_PROP_AUTOFOCUS, 0)
    except Exception:
        pass


def _hue_to_wavelength(hue):
    """Konversi Hue OpenCV (0-180) ke panjang gelombang (nm) via interpolasi piecewise-linear."""
    table = config.HUE_TO_WL_TABLE

    if hue <= table[0][0]:
        return table[0][1]
    if hue >= table[-1][0]:
        return table[-1][1]

    for i in range(len(table) - 1):
        h0, wl0 = table[i]
        h1, wl1 = table[i + 1]
        if h0 <= hue <= h1:
            t = (hue - h0) / max(h1 - h0, 1e-6)
            return wl0 + t * (wl1 - wl0)

    return table[-1][1]


# Coba kunci auto-settings saat modul diimpor
if cap is not None and cap.isOpened():
    _lock_camera_settings(cap)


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
    global _ema_lux, _ema_wl, _ema_initialized

    while True:
        if cap is None or not cap.isOpened():
            break

        ok, frame = cap.read()
        if not ok:
            continue

        roi = frame

        if roi.size > 0:
            hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

            # --- Intensitas Cahaya (dari seluruh frame) ---
            avg_v = float(hsv[:, :, 2].mean())
            raw_lux = (avg_v / 255.0) * 1000
            state.raw_lux = raw_lux

            lux = max(0.0, raw_lux - state.dark_lux_offset)

            # --- Panjang Gelombang (dari piksel chromatic saja) ---
            # Filter: hanya piksel dengan Saturation dan Value cukup tinggi
            mask = (hsv[:, :, 1] >= config.SAT_THRESHOLD) & (hsv[:, :, 2] >= config.VAL_THRESHOLD)
            total_pixels = hsv.shape[0] * hsv.shape[1]
            chromatic_count = int(mask.sum())

            if lux <= 0.01:
                raw_wl = 0.0
                lux = 0.0
            elif chromatic_count < total_pixels * config.MIN_CHROMATIC_RATIO:
                # Terlalu sedikit piksel berwarna — kemungkinan putih/abu-abu/hitam
                raw_wl = 0.0
            else:
                # Histogram Hue dari piksel chromatic untuk mencari warna dominan
                hue_values = hsv[:, :, 0][mask]
                hist = cv2.calcHist(
                    [hue_values.reshape(-1, 1).astype(np.uint8)],
                    [0], None, [180], [0, 180]
                )
                dominant_hue = float(np.argmax(hist))
                raw_wl = _hue_to_wavelength(dominant_hue)

            # --- EMA Smoothing ---
            if not _ema_initialized:
                _ema_lux = lux
                _ema_wl = raw_wl
                _ema_initialized = True
            else:
                alpha = config.EMA_ALPHA
                _ema_lux = _ema_lux + alpha * (lux - _ema_lux)

                # Untuk wavelength: jika raw_wl = 0 (achromatic), decay ke 0 secara perlahan
                if raw_wl == 0.0 and _ema_wl > 0:
                    _ema_wl = _ema_wl * (1 - alpha)
                    if _ema_wl < 1.0:
                        _ema_wl = 0.0
                else:
                    _ema_wl = _ema_wl + alpha * (raw_wl - _ema_wl)

            state.sensor_data["intensity_lux"] = round(_ema_lux, 2)
            state.sensor_data["wavelength"] = round(_ema_wl, 2)

        _, buf = cv2.imencode(".jpg", frame)
        yield (b"--frame\r\n"
               b"Content-Type: image/jpeg\r\n\r\n" + buf.tobytes() + b"\r\n")
