import os

IMAGE_DIR = os.path.join(os.path.dirname(__file__), "captures")
os.makedirs(IMAGE_DIR, exist_ok=True)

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
