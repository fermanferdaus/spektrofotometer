import os
import imageio_ffmpeg

FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
VIDEO_DIR = os.path.join(os.path.dirname(__file__), "recordings")
os.makedirs(VIDEO_DIR, exist_ok=True)

# --- Konfigurasi Percobaan ---
EXPERIMENT_GROUPS = [
    {"name": "Kuvet Kosong", "trials": 3},
    {"name": "Aquabidest (I\u2080)", "trials": 3},
    {"name": "Larutan Pewarna Makanan (I)", "trials": 3},
]

MAX_EXPERIMENTS = sum(g["trials"] for g in EXPERIMENT_GROUPS)

# Rentang panjang gelombang spektrum visible (nm)
WL_MIN = 380
WL_MAX = 700
