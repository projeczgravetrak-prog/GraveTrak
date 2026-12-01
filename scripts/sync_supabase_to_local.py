"""Plan or apply a non-destructive Supabase -> local PostgreSQL data merge.

Existing local rows are preserved. Only source rows with no matching local
primary key or configured natural key are inserted. Supabase is read-only.
"""
from __future__ import annotations

import argparse
import json
import os
import pickle
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb


ROOT = Path(__file__).resolve().parents[1]
SUPABASE_CONFIG = ROOT / ".tmp" / "supabase-demo" / "connection-private.json"
SCOPES = ("api_", "auth_", "authtoken_")
NATURAL_KEYS = {
    "auth_user": ("username",),
    "api_cemetery": ("code",),
    "api_cemeterysection": ("cemetery_id", "name"),
    "api_retiredcemeterysection": ("cemetery_id", "name"),
    "api_columbariumslot": ("cemetery_map", "section", "floor", "col", "slot_index"),
    "api_grave": ("grave_id",),
    "api_burialplot": ("plot_id",),
    "api_burialapplication": ("application_id",),
    "api_userprofile": ("user_id",),
    "api_burialdocument": ("application_id", "document_type"),
    "api_interviewschedule": ("application_id",),
    "api_savedgrave": ("user_id", "cemetery", "grave_id"),
    "api_systemsettings": ("setting_key",),
    "api_deathcertificatereview": ("document_id",),
    "api_emailoutbox": ("notification_id",),
    "api_smsoutbox": ("event_key",),
    "api_notification": ("event_key",),
}


def config() -> dict[str, Any]:
    return json.loads(SUPABASE_CONFIG.read_text(encoding="utf-8-sig"))


def local_parameters(args: argparse.Namespace) -> dict[str, Any]:
    password = os.environ.get("LOCAL_DB_PASSWORD") or os.environ.get("DB_PASSWORD")
    if not password:
        raise RuntimeError("Set LOCAL_DB_PASSWORD in this PowerShell session.")
    return {
        "host": args.local_host,
        "port": args.local_port,
        "dbname": args.local_db,
        "user": args.local_user,
        "password": password,
        "connect_timeout": 15,
    }


def cloud_parameters() -> dict[str, Any]:
    data = config()
    return {
        "host": data["host"], "port": data["port"], "dbname": data["database"],
        "user": data["user"], "password": data["password"],
        "sslmode": data["sslmode"], "connect_timeout": 15,
    }


def table_names(connection: psycopg.Connection) -> list[str]:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname='public' "
            "AND (tablename LIKE 'api_%' OR tablename LIKE 'auth_%' OR tablename LIKE 'authtoken_%') "
            "ORDER BY tablename"
        )
        return [row[0] for row in cursor.fetchall()]


def schema(connection: psycopg.Connection, table: str) -> dict[str, Any]:
    with connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(
            "SELECT column_name, udt_name FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name=%s ORDER BY ordinal_position",
            (table,),
        )
        columns = [row["column_name"] for row in cursor.fetchall()]
        types = {}
        cursor.execute(
            "SELECT column_name, udt_name FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name=%s", (table,)
        )
        types = {row["column_name"]: row["udt_name"] for row in cursor.fetchall()}
        cursor.execute(
            "SELECT a.attname FROM pg_index i "
            "JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(num, ord) ON true "
            "JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num "
            "WHERE i.indrelid=to_regclass(%s) AND i.indisprimary ORDER BY k.ord",
            (f"public.{table}",),
        )
        primary_key = tuple(row["attname"] for row in cursor.fetchall())
    if not primary_key:
        raise RuntimeError(f"Table {table} has no primary key; merge refused.")
    return {"columns": columns, "types": types, "primary_key": primary_key}


def foreign_keys(connection: psycopg.Connection, tables: set[str]) -> dict[str, dict[str, tuple[str, str]]]:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT conrelid::regclass::text, a.attname, confrelid::regclass::text, b.attname "
            "FROM pg_constraint c "
            "JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1] "
            "JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1] "
            "JOIN pg_namespace n ON n.oid=c.connamespace "
            "WHERE c.contype='f' AND n.nspname='public' AND array_length(c.conkey,1)=1"
        )
        result: dict[str, dict[str, tuple[str, str]]] = defaultdict(dict)
        for table, field, referenced, key in cursor.fetchall():
            referenced = referenced.split(".")[-1].strip('"')
            if table in tables and referenced in tables:
                result[table][field] = (referenced, key)
        return result


def rows(connection: psycopg.Connection, table: str, columns: list[str]) -> list[dict[str, Any]]:
    with connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(sql.SQL("SELECT {} FROM public.{}").format(
            sql.SQL(",").join(map(sql.Identifier, columns)), sql.Identifier(table)))
        return list(cursor.fetchall())


def key(row: dict[str, Any], fields: tuple[str, ...]) -> tuple[Any, ...]:
    return tuple(row.get(field) for field in fields)


def natural_identity(table: str, row: dict[str, Any], primary: tuple[str, ...]) -> tuple[Any, ...]:
    if table == "api_burialrecord":
        locations = tuple(field for field in ("niche_id", "grave_id", "plot_id") if row.get(field) is not None)
        if len(locations) != 1:
            raise RuntimeError("A burial record has an ambiguous inventory location; merge refused.")
        return (locations[0], row[locations[0]])
    if table == "api_notification" and row.get("event_key") is None:
        return ("legacy-primary-key", row.get(primary[0]))
    fields = NATURAL_KEYS.get(table, primary)
    return key(row, fields)


def dependency_order(tables: set[str], fks: dict[str, dict[str, tuple[str, str]]]) -> list[str]:
    edges = {table: set() for table in tables}
    for table, fields in fks.items():
        for referenced, _ in fields.values():
            if referenced != table:
                edges[table].add(referenced)
    ordered: list[str] = []
    remaining = set(tables)
    while remaining:
        ready = sorted(table for table in remaining if not (edges[table] & remaining))
        if not ready:
            ready = [sorted(remaining)[0]]
        ordered.extend(ready)
        remaining.difference_update(ready)
    return ordered


def build_plan(cloud: psycopg.Connection, local: psycopg.Connection) -> dict[str, Any]:
    cloud_tables = set(table_names(cloud))
    local_tables = set(table_names(local))
    tables = cloud_tables & local_tables
    if cloud_tables - local_tables:
        raise RuntimeError("Local database schema is missing tables: " + ", ".join(sorted(cloud_tables - local_tables)))
    cloud_fks = foreign_keys(cloud, tables)
    local_fks = foreign_keys(local, tables)
    if cloud_fks != local_fks:
        raise RuntimeError("Local and Supabase foreign-key schemas differ; merge refused.")
    order = dependency_order(tables, cloud_fks)
    plan_tables: dict[str, Any] = {}
    mappings: dict[str, dict[tuple[Any, ...], tuple[Any, ...]]] = {}
    for table in order:
        cloud_schema = schema(cloud, table)
        local_schema = schema(local, table)
        if cloud_schema != local_schema:
            raise RuntimeError(f"Schema mismatch in {table}; merge refused.")
        cloud_rows = rows(cloud, table, cloud_schema["columns"])
        local_rows = rows(local, table, local_schema["columns"])
        primary = cloud_schema["primary_key"]
        local_by_pk = {key(row, primary): row for row in local_rows}
        local_by_natural = {natural_identity(table, row, primary): row for row in local_rows}
        mapping: dict[tuple[Any, ...], tuple[Any, ...]] = {}
        inserts = []
        matched = 0
        for row in cloud_rows:
            source_pk = key(row, primary)
            candidate = dict(row)
            for field, (referenced, _) in cloud_fks.get(table, {}).items():
                value = candidate.get(field)
                if value is None or referenced not in mappings:
                    continue
                target_pk = mappings[referenced].get((value,))
                if target_pk is not None:
                    candidate[field] = target_pk[0]
            existing = local_by_pk.get(source_pk) or local_by_natural.get(natural_identity(table, candidate, primary))
            if existing:
                mapping[source_pk] = key(existing, primary)
                matched += 1
            else:
                mapping[source_pk] = source_pk
                inserts.append(row)
        mappings[table] = mapping
        plan_tables[table] = {
            "columns": cloud_schema["columns"], "types": cloud_schema["types"],
            "primary_key": primary, "source_count": len(cloud_rows),
            "local_count": len(local_rows), "matched_existing": matched,
            "insert_count": len(inserts), "rows": inserts,
        }
    return {"order": order, "tables": plan_tables, "foreign_keys": cloud_fks, "mappings": mappings}


def translated(row: dict[str, Any], table: str, fks: dict[str, dict[str, tuple[str, str]]], mappings: dict[str, dict[tuple[Any, ...], tuple[Any, ...]]], schemas: dict[str, dict[str, Any]]) -> dict[str, Any]:
    result = dict(row)
    for field, (referenced, referenced_key) in fks.get(table, {}).items():
        value = result.get(field)
        if value is None or referenced not in mappings:
            continue
        source_key = (value,)
        target_key = mappings[referenced].get(source_key)
        if target_key is not None:
            result[field] = target_key[0]
    return result


def apply_plan(plan: dict[str, Any], local: psycopg.Connection) -> dict[str, Any]:
    mappings = plan["mappings"]
    inserted = {}
    with local.transaction():
        with local.cursor() as cursor:
            for table in plan["order"]:
                details = plan["tables"][table]
                count = 0
                if details["rows"]:
                    columns = details["columns"]
                    placeholders = sql.SQL(",").join(sql.Placeholder() for _ in columns)
                    statement = sql.SQL("INSERT INTO public.{} ({}) VALUES ({}) ON CONFLICT DO NOTHING").format(
                        sql.Identifier(table), sql.SQL(",").join(map(sql.Identifier, columns)), placeholders)
                    for row in details["rows"]:
                        row = translated(row, table, plan["foreign_keys"], mappings, plan["tables"])
                        values = []
                        for column in columns:
                            value = row.get(column)
                            if details["types"].get(column) == "jsonb" and value is not None:
                                value = Jsonb(value)
                            values.append(value)
                        cursor.execute(statement, values)
                        count += cursor.rowcount
                    if count != len(details["rows"]):
                        raise RuntimeError(
                            f"Unexpected local conflict while inserting {table}: "
                            f"planned {len(details['rows'])}, inserted {count}."
                        )
                inserted[table] = count
                if details["rows"] and len(details["primary_key"]) == 1:
                    primary = details["primary_key"][0]
                    cursor.execute("SELECT pg_get_serial_sequence(%s, %s)", (f"public.{table}", primary))
                    sequence = cursor.fetchone()[0]
                    if sequence:
                        cursor.execute(sql.SQL("SELECT max({}) FROM public.{}").format(
                            sql.Identifier(primary), sql.Identifier(table)))
                        maximum = cursor.fetchone()[0]
                        if maximum is not None:
                            cursor.execute("SELECT setval(%s::regclass, %s, true)", (sequence, maximum))
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Insert missing rows; default is read-only plan.")
    parser.add_argument("--save-plan", type=Path, help="Save the read-only plan privately for a later local-only apply.")
    parser.add_argument("--apply-plan", type=Path, help="Apply a previously saved plan without reconnecting to Supabase.")
    parser.add_argument("--local-db", default="gravetrak_groupmates_20261129")
    parser.add_argument("--local-host", default="127.0.0.1")
    parser.add_argument("--local-port", default="5432")
    parser.add_argument("--local-user", default="postgres")
    args = parser.parse_args()
    local_params = local_parameters(args)
    if args.apply_plan:
        with args.apply_plan.open("rb") as handle:
            plan = pickle.load(handle)
        with psycopg.connect(**local_params) as local:
            inserted = apply_plan(plan, local)
        print(json.dumps({"applied": True, "inserted_by_table": {k: v for k, v in inserted.items() if v}}, indent=2))
        return
    if not SUPABASE_CONFIG.is_file():
        raise RuntimeError("Supabase private connection configuration is missing.")
    with psycopg.connect(**cloud_parameters()) as cloud, psycopg.connect(**local_params) as local:
        cloud.execute("SET default_transaction_read_only=on")
        plan = build_plan(cloud, local)
    summary = {
        table: {k: details[k] for k in ("source_count", "local_count", "matched_existing", "insert_count")}
        for table, details in plan["tables"].items() if details["insert_count"]
    }
    print(json.dumps({"read_only_source": True, "apply": args.apply, "missing_by_table": summary}, indent=2, default=str))
    if args.save_plan:
        args.save_plan.parent.mkdir(parents=True, exist_ok=True)
        with args.save_plan.open("wb") as handle:
            pickle.dump(plan, handle, protocol=pickle.HIGHEST_PROTOCOL)
        print(json.dumps({"saved_plan": str(args.save_plan)}))
    if args.apply:
        with psycopg.connect(**local_params) as local:
            inserted = apply_plan(plan, local)
        print(json.dumps({"applied": True, "inserted_by_table": {k: v for k, v in inserted.items() if v}}, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit(f"Sync refused or failed ({type(error).__name__}): {error}")
