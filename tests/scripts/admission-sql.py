"""Disposable PostgreSQL proof, synthetic policy and opaque IDs only."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from statistics import quantiles
import json
import os
import subprocess
import time

SCHEMA = "mch_admission"
PSQL = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
RESERVE = "mch_admission.reserve(mch_admission.opaque_key,mch_admission.route,mch_admission.provider,bigint)"
ADMIT = "mch_admission.admit(mch_admission.opaque_key,mch_admission.route,mch_admission.opaque_key,mch_admission.opaque_key)"
SETTLE = "mch_admission.settle(mch_admission.opaque_key,bigint)"
EXPECTED_ENV = {"PGHOST":"127.0.0.1", "PGPORT":"5432", "PGUSER":"postgres",
                "PGDATABASE":"admission_test", "PGPASSWORD":"synthetic-ci-password"}
if os.environ.get("MCH_DISPOSABLE_ADMISSION_DB") != "1" or any(
    os.environ.get(key) != value for key, value in EXPECTED_ENV.items()
):
    raise SystemExit("Only the explicitly disposable loopback database is allowed")
# Ignore other PostgreSQL environment controls (e.g. PGSERVICE or PGHOSTADDR).
DB_ENV = {key:value for key,value in os.environ.items() if not key.startswith("PG")}
DB_ENV.update(EXPECTED_ENV)


class SqlFailure(AssertionError):
    pass


def sql(command, *, error=False, name=None):
    env = dict(DB_ENV)
    if name:
        env["PGAPPNAME"] = name
    result = subprocess.run(PSQL + ["-c", command], env=env, text=True,
                            capture_output=True, timeout=10)
    if error:
        assert result.returncode != 0, "Expected PostgreSQL error"
        return result.stderr
    if result.returncode != 0:
        raise SqlFailure(result.stderr)
    return result.stdout.strip()


def opaque(value):
    return sha256(value.encode()).hexdigest()


def reserve(operation, units=1, route="check", provider="nexus"):
    return f"SELECT {SCHEMA}.reserve('{opaque(operation)}','{route}','{provider}',{units})"


def admit(operation, ip="ip", token="token"):
    return f"SELECT {SCHEMA}.admit('{opaque(operation)}','check','{opaque(ip)}','{opaque(token)}')"


def reset(hour=3, day=10, rate=3):
    sql(f"""
      TRUNCATE {SCHEMA}.receipt, {SCHEMA}.rate_window, {SCHEMA}.hourly_count, {SCHEMA}.daily_count;
      UPDATE {SCHEMA}.route_policy SET hourly_limit={hour}, rate_limit=CASE WHEN rate_limit IS NULL THEN NULL ELSE {rate} END;
      UPDATE {SCHEMA}.daily_policy SET maximum_units={day};
    """)


def parallel(commands, workers=12):
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(sql, commands))


def exactly(commands, count):
    results = parallel(commands)
    assert results.count("granted") == count, results
    assert all(result in ("granted", "denied", "duplicate") for result in results), results
    return results


def original(signature):
    return sql(f"SELECT pg_get_functiondef('{signature}'::regprocedure)")


def wait_for_sleep(name):
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        if sql(f"SELECT count(*) FROM pg_stat_activity WHERE application_name='{name}' AND wait_event='PgSleep'") == "1":
            return
        time.sleep(0.025)
    raise AssertionError("Instrumented transaction never reached the gap")


# Migration must apply to an empty, disposable database.
assert sql("SELECT count(*) FROM pg_namespace WHERE nspname='mch_admission'") == "0"
subprocess.run(PSQL + ["-f", "migrations/600-shared-admission.sql"], check=True, timeout=20, env=DB_ENV)
assert sql(f"SELECT count(*) FROM {SCHEMA}.route_policy") == "0"
assert sql(reserve("no-policy")) == "unavailable"
assert sql(admit("no-policy")) == "unavailable"
sql(f"""
 INSERT INTO {SCHEMA}.route_policy
 SELECT route,3,CASE WHEN route IN ('check_astra','summary_astra') THEN NULL ELSE 3 END,
 CASE WHEN route IN ('check_astra','summary_astra') THEN NULL ELSE 10000 END
 FROM unnest(enum_range(NULL::{SCHEMA}.route)) route;
 INSERT INTO {SCHEMA}.daily_policy SELECT provider,10 FROM unnest(enum_range(NULL::{SCHEMA}.provider)) provider;
""")

# On the disposable service only, separate count correctness from host scheduling.
# Keep the migration's shipped timeout and exercise it separately below.
for signature in (RESERVE, ADMIT, SETTLE):
    assert sql(f"SELECT 'lock_timeout=150ms' = ANY(proconfig) FROM pg_proc WHERE oid='{signature}'::regprocedure") == "t"
    sql(f"ALTER FUNCTION {signature} SET lock_timeout TO '5s'")

reset(hour=20, day=10)
assert sql(reserve("check-astra",10,route="check_astra",provider="astra")) == "granted"
assert sql(reserve("summary-astra",10,route="summary_astra",provider="astra_summary")) == "granted"
assert sql(reserve("summary-wrong-provider",0,route="summary_astra",provider="astra")) == "denied"
assert sql(reserve("check-exhausted",1,route="check_astra",provider="astra")) == "denied"
assert sql(reserve("summary-exhausted",1,route="summary_astra",provider="astra_summary")) == "denied"

reset()
exactly([reserve(f"hour-{i}") for i in range(24)], 3)
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "3"

reset(hour=20, day=3)
exactly([reserve(f"day-{i}", route="check" if i % 2 else "summary") for i in range(24)], 3)
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "3"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "3"

reset()
same = exactly([reserve("same-operation") for _ in range(24)], 1)
assert same.count("duplicate") == 23
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "1"

reset()
exactly([admit(f"ip-{i}", token=f"token-{i}") for i in range(24)], 3)
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window WHERE scope='ip'") == "3"
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window WHERE scope='token'") == "3"

reset()
exactly([admit(f"token-{i}", ip=f"ip-{i}") for i in range(24)], 3)
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window WHERE scope='ip'") == "3"
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window WHERE scope='token'") == "3"
reset()
same = exactly([admit("same-free") for _ in range(24)], 1)
assert same.count("duplicate") == 23

reset(rate=1)
assert sql(admit("first", "ip1", "token1")) == "granted"
assert sql(admit("ip-refused", "ip1", "token2")) == "denied"
assert sql(admit("token-refused", "ip2", "token1")) == "denied"
assert sql(admit("both-free", "ip2", "token2")) == "granted"
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window") == "4"

reset(hour=8, day=4)
assert sql(reserve("settle", 4)) == "granted"
settle = lambda operation, actual: f"SELECT {SCHEMA}.settle('{opaque(operation)}',{actual})"
assert sql(settle("unknown", 0)) == "f"
assert sql(settle("settle", 5)) == "f"
assert sql(settle("settle", 2)) == "t"
assert sql(settle("settle", 0)) == "f"
assert sql(reserve("remaining", 2)) == "granted"
assert sql(reserve("daily-refused", 1)) == "denied"

# Confirmed session usage can exceed the reservation and the daily allowance.
reset(hour=8, day=10)
assert sql(reserve("session", 10, route="transcription_secret", provider="openai")) == "granted"
assert sql(settle("session", 31)) == "f"
assert parallel([settle("session", 30) for _ in range(8)]).count("t") == 1
assert sql(settle("session", 0)) == "f"
assert sql(f"SELECT reserved FROM {SCHEMA}.daily_count WHERE provider='openai'") == "30"
assert sql(reserve("another-session", 1, route="transcription_secret", provider="openai")) == "denied"

# Simulate counters from the preceding UTC hour/day without manipulating the
# server clock; new windows have their own rows, and late cleanup preserves current ones.
reset()
sql(f"""
 INSERT INTO {SCHEMA}.hourly_count VALUES ('check',date_trunc('hour',clock_timestamp(),'UTC')-interval '1 hour',3);
 INSERT INTO {SCHEMA}.daily_count VALUES ('nexus',(clock_timestamp() AT TIME ZONE 'UTC')::date-1,10);
 INSERT INTO {SCHEMA}.hourly_count VALUES ('check',date_trunc('hour',clock_timestamp(),'UTC')-interval '3 days',3);
 INSERT INTO {SCHEMA}.daily_count VALUES ('nexus',(clock_timestamp() AT TIME ZONE 'UTC')::date-3,10);
 INSERT INTO {SCHEMA}.rate_window VALUES ('check','ip','{opaque("expired-ip")}',ARRAY[clock_timestamp()-interval '1 day'],clock_timestamp()-interval '1 day');
 INSERT INTO {SCHEMA}.receipt(operation,created_at,route) VALUES ('{opaque("expired-operation")}',clock_timestamp()-interval '31 days','check');
""")
exactly([reserve(f"new-window-{i}") for i in range(8)], 3)
sql(f"""
 DELETE FROM {SCHEMA}.hourly_count WHERE hour < date_trunc('hour',clock_timestamp(),'UTC')-interval '2 days';
 DELETE FROM {SCHEMA}.daily_count WHERE day < (clock_timestamp() AT TIME ZONE 'UTC')::date-2;
 DELETE FROM {SCHEMA}.rate_window WHERE expires_at < clock_timestamp();
 DELETE FROM {SCHEMA}.receipt WHERE created_at < clock_timestamp()-interval '30 days';
""")
assert sql(reserve("still-closed")) == "denied"
assert sql(f"SELECT count(*) FROM {SCHEMA}.hourly_count") == "2"
assert sql(f"SELECT count(*) FROM {SCHEMA}.daily_count") == "2"
assert sql(f"SELECT count(*) FROM {SCHEMA}.rate_window WHERE identity='{opaque('expired-ip')}'") == "0"
assert sql(f"SELECT count(*) FROM {SCHEMA}.receipt WHERE operation='{opaque('expired-operation')}'") == "0"
# Settlement after rollover adjusts only the retained old day.
sql(f"""INSERT INTO {SCHEMA}.receipt(operation,created_at,route,provider,units)
 VALUES ('{opaque("old-day")}',clock_timestamp()-interval '1 day','check','nexus',4)""")
assert sql(settle("old-day",2)) == "t"
assert sql(f"SELECT reserved FROM {SCHEMA}.daily_count WHERE day=(clock_timestamp() AT TIME ZONE 'UTC')::date-1") == "8"
assert sql(f"SELECT reserved FROM {SCHEMA}.daily_count WHERE day=(clock_timestamp() AT TIME ZONE 'UTC')::date") == "3"

# Old sliding-window entries cease to count while recent ones still do.
reset(rate=1)
sql(f"""INSERT INTO {SCHEMA}.rate_window VALUES
 ('check','ip','{opaque("ip")}',ARRAY[clock_timestamp()-interval '1 minute'],clock_timestamp()+interval '1 minute'),
 ('check','token','{opaque("token")}',ARRAY[clock_timestamp()-interval '1 minute'],clock_timestamp()+interval '1 minute')""")
assert sql(admit("after-cutoff")) == "granted"
assert sql(admit("still-recent")) == "denied"
assert sql(f"SELECT sum(cardinality(times)) FROM {SCHEMA}.rate_window") == "2"

# Hold a real counter row in another connection; lock timeout is an error,
# not a grant, and the transaction creates no receipt.
reset()
sql(f"ALTER FUNCTION {RESERVE} SET lock_timeout TO '150ms'")
assert sql(reserve("hold-seed")) == "granted"
with ThreadPoolExecutor(max_workers=1) as pool:
    hold = pool.submit(sql, f"BEGIN; SELECT * FROM {SCHEMA}.daily_count FOR UPDATE; SELECT pg_sleep(2); COMMIT;", name="admission_hold")
    wait_for_sleep("admission_hold")
    started = time.monotonic()
    error = sql(reserve("blocked"), error=True)
    assert "55P03" in error, error
    assert time.monotonic() - started < 1.5, "lock wait exceeded bound"
    hold.result()
assert sql(f"SELECT count(*) FROM {SCHEMA}.receipt WHERE operation='{opaque('blocked')}'") == "0"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "1"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "1"
assert sql(reserve("blocked")) == "granted"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "2"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "2"
sql(f"ALTER FUNCTION {RESERVE} SET lock_timeout TO '5s'")

# Match the adapter's transaction batch: transaction-local timeout followed by
# a reserve which must wait on a counter row. A failed batch rolls back all writes.
reset()
assert sql(reserve("timeout-seed")) == "granted"
with ThreadPoolExecutor(max_workers=1) as pool:
    hold = pool.submit(sql, f"BEGIN; SELECT * FROM {SCHEMA}.daily_count FOR UPDATE; SELECT pg_sleep(2); COMMIT;", name="admission_statement_hold")
    wait_for_sleep("admission_statement_hold")
    result = subprocess.run(
        PSQL + ["-c", "BEGIN", "-c", "SELECT set_config('statement_timeout', '250', true)",
                "-c", reserve("statement-blocked"), "-c", "COMMIT"],
        env=DB_ENV, text=True, capture_output=True, timeout=5)
    assert result.returncode != 0 and "57014" in result.stderr, result.stderr
    hold.result()
assert sql(f"SELECT count(*) FROM {SCHEMA}.receipt WHERE operation='{opaque('statement-blocked')}'") == "0"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "1"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "1"
assert sql(reserve("statement-blocked")) == "granted"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "2"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "2"

# A late first request may reach SQL only after compensation has found no
# receipt. That false settlement is final and the late grant remains counted.
reset()
with ThreadPoolExecutor(max_workers=1) as pool:
    late = pool.submit(sql, "SELECT pg_sleep(2); " + reserve("late-first"), name="admission_late_first")
    wait_for_sleep("admission_late_first")
    assert sql(settle("late-first", 0)) == "f"
    assert late.result().splitlines()[-1] == "granted"
assert sql(f"SELECT count(*) FROM {SCHEMA}.receipt WHERE operation='{opaque('late-first')}'") == "1"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.hourly_count") == "1"
assert sql(f"SELECT sum(reserved) FROM {SCHEMA}.daily_count") == "1"

# A test-only pause at the exact pre-SELECT gap allows a second connection to
# delete an existing counter. The deployed function definition is restored.
for signature, target, statement, deletion, seed, call in [
    (RESERVE, "hour", "SELECT reserved INTO v_hour_count", "hourly_count", reserve("seed"), reserve("missing")),
    (RESERVE, "day", "SELECT reserved INTO v_day_count", "daily_count", reserve("seed"), reserve("missing")),
    (ADMIT, "ip", "SELECT times INTO v_ip", "rate_window WHERE scope='ip'", admit("seed"), admit("missing")),
    (ADMIT, "token", "SELECT times INTO v_token", "rate_window WHERE scope='token'", admit("seed"), admit("missing")),
]:
    reset()
    assert sql(seed) == "granted"
    definition = original(signature)
    assert statement in definition
    try:
        sql(definition.replace(statement, "PERFORM pg_sleep(1); " + statement, 1))
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(sql, call, name="admission_gap")
            wait_for_sleep("admission_gap")
            sql(f"DELETE FROM {SCHEMA}.{deletion}")
            assert pending.result() == "unavailable", target
        assert sql(f"SELECT count(*) FROM {SCHEMA}.receipt WHERE operation='{opaque('missing')}'") == "0"
    finally:
        sql(definition)

# No ordinary role can inspect or mutate configuration or call admission.
sql("CREATE ROLE admission_unprivileged NOLOGIN")
for statement in [
    f"SELECT * FROM {SCHEMA}.daily_policy",
    f"UPDATE {SCHEMA}.daily_policy SET maximum_units=1",
    reserve("unprivileged"),
]:
    assert "42501" in sql("SET ROLE admission_unprivileged; " + statement, error=True)

# Negative control only in this disposable database. Remove row locks and
# synchronize contenders after reading counters so the invariant fails.
reset(hour=1, day=100)
sql(f"""
 INSERT INTO {SCHEMA}.hourly_count VALUES ('check',date_trunc('hour',clock_timestamp(),'UTC'),0);
 INSERT INTO {SCHEMA}.daily_count VALUES ('nexus',(clock_timestamp() AT TIME ZONE 'UTC')::date,0);
""")
definition = original(RESERVE)
try:
    changed = definition.replace(" FOR UPDATE", "")
    assert changed != definition
    changed = changed.replace("IF v_hour_count >=", "PERFORM pg_sleep(0.4); IF v_hour_count >=", 1)
    sql(changed)
    results = parallel([reserve(f"sabotage-{i}", 0) for i in range(12)])
    assert results.count("granted") > 1, "negative control did not prove the limit assertion"
finally:
    sql(definition)
reset(hour=1, day=100)
exactly([reserve(f"restored-{i}", 0) for i in range(12)], 1)
print("SQL migration, contention, missing-row, lock timeout, privileges and negative control passed")

# Restore shipped settings before the separate latency sample.
for signature in (RESERVE, ADMIT, SETTLE):
    sql(f"ALTER FUNCTION {signature} SET lock_timeout TO '150ms'")

# One-minute contention sample on a single provider/day row. Each sample
# includes local psql process/connection overhead and only fictional costs.
reset(hour=1000000, day=1000000)
end = time.monotonic() + 60
def measure(worker):
    durations = []
    lock_timeouts = 0
    i = 0
    while time.monotonic() < end:
        start = time.monotonic()
        try:
            result = sql(reserve(f"measure-{worker}-{i}"))
            assert result == "granted", result
            durations.append((time.monotonic()-start)*1000)
        except SqlFailure as failure:
            if "55P03" not in str(failure):
                raise
            lock_timeouts += 1
        i += 1
    return durations, lock_timeouts
measurement_start = time.monotonic()
with ThreadPoolExecutor(max_workers=8) as pool:
    groups = list(pool.map(measure, range(8)))
samples = [value for durations, _ in groups for value in durations]
lock_timeouts = sum(count for _, count in groups)
elapsed = time.monotonic() - measurement_start
assert len(samples) >= 2, "Insufficient successful timing samples"
percentiles = quantiles(samples, n=100)
Path("admission-synthetic-measurement.json").write_text(json.dumps({
    "scope": "synthetic PostgreSQL service, local psql process/connection included",
    "workers": 8, "seconds": elapsed, "grants": len(samples), "lock_timeouts": lock_timeouts,
    "grants_per_second": len(samples)/elapsed, "p95_ms": percentiles[94], "p99_ms": percentiles[98]
}, indent=2))
