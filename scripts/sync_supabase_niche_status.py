"""Synchronize only columbarium niche statuses from Supabase to local PostgreSQL."""
from __future__ import annotations

import json
import os
from pathlib import Path

import psycopg


ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / ".tmp" / "supabase-demo" / "connection-private.json"
IDENTITY = ("cemetery_map", "section", "floor", "col", "slot_index")


def main() -> None:
    if not os.environ.get("LOCAL_DB_PASSWORD"):
        raise RuntimeError("Set LOCAL_DB_PASSWORD in the PowerShell session.")
    cfg = json.loads(CONFIG.read_text(encoding="utf-8-sig"))
    cloud_params = {
        "host": cfg["host"], "port": cfg["port"], "dbname": cfg["database"],
        "user": cfg["user"], "password": cfg["password"], "sslmode": cfg["sslmode"],
        "connect_timeout": 15,
    }
    local_params = {
        "host": "127.0.0.1", "port": 5432, "dbname": "gravetrak_groupmates_20261129",
        "user": "postgres", "password": os.environ["LOCAL_DB_PASSWORD"], "connect_timeout": 15,
    }
    query = """SELECT cemetery_map, section, floor, col, slot_index, status
               FROM public.api_columbariumslot"""
    with psycopg.connect(**cloud_params) as cloud, psycopg.connect(**local_params) as local:
        cloud.execute("SET default_transaction_read_only=on")
        with cloud.cursor() as cursor:
            cursor.execute(query)
            cloud_rows = cursor.fetchall()
        cloud_status = {tuple(row[:-1]): row[-1] for row in cloud_rows}
        changed = 0
        unmatched = 0
        with local.transaction():
            with local.cursor() as cursor:
                cursor.execute("""SELECT id, cemetery_map, section, floor, col, slot_index, status
                                 FROM public.api_columbariumslot
                                 FOR UPDATE""")
                for row in cursor.fetchall():
                    row_id, *identity, old_status = row
                    new_status = cloud_status.get(tuple(identity))
                    if new_status is None:
                        unmatched += 1
                        continue
                    if old_status != new_status:
                        cursor.execute(
                            "UPDATE public.api_columbariumslot SET status=%s WHERE id=%s",
                            (new_status, row_id),
                        )
                        changed += 1
        with local.cursor() as cursor:
            cursor.execute("""SELECT cemetery_map, section, status, count(*)
                             FROM public.api_columbariumslot
                             WHERE upper(trim(section))='SECTION A'
                             GROUP BY cemetery_map, section, status
                             ORDER BY cemetery_map, status""")
            section_a = cursor.fetchall()
    print(json.dumps({
        "source_rows": len(cloud_status),
        "local_unmatched_rows": unmatched,
        "status_rows_changed": changed,
        "updated_field_only": "status",
        "section_a_after": section_a,
        "supabase_modified": False,
    }, indent=2, default=str))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit(f"Status sync failed ({type(error).__name__}): {error}")
