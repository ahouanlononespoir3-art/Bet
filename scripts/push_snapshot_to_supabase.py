"""Upload the current MONEY snapshot to the protected Supabase snapshot store."""
from __future__ import annotations

import gzip
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data" / "snapshot.json"
FUNCTION_URL = "https://dwjddmtnunnvilkfwwua.supabase.co/functions/v1/money-snapshot-store"

def main() -> int:
    token = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not token:
        print("Erreur : variable SUPABASE_SERVICE_ROLE_KEY absente.", file=sys.stderr)
        return 2
    if not SNAPSHOT.is_file():
        print(f"Erreur : instantané introuvable : {SNAPSHOT}", file=sys.stderr)
        return 2

    with SNAPSHOT.open("r", encoding="utf-8") as handle:
        snapshot = json.load(handle)

    if not isinstance(snapshot, dict) or not isinstance(snapshot.get("events"), list):
        print("Erreur : format de snapshot invalide.", file=sys.stderr)
        return 2

    raw = json.dumps({"snapshot": snapshot}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    compressed = gzip.compress(raw, compresslevel=6)
    request = urllib.request.Request(
        FUNCTION_URL,
        data=compressed,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Content-Encoding": "gzip",
            "Accept": "application/json",
        },
    )
    print(f"Instantané : {len(snapshot['events'])} événements ; {len(snapshot.get('forecasts', []))} prévisions.")
    print(f"Taille : {len(raw):,} octets ; compressé : {len(compressed):,} octets.")
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            result = json.loads(response.read().decode("utf-8"))
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 0 if result.get("ok") else 1
    except urllib.error.HTTPError as error:
        detail = error.read(4000).decode("utf-8", "replace")
        print(f"Erreur HTTP {error.code}: {detail}", file=sys.stderr)
        return 1
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"Erreur réseau : {type(error).__name__}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
