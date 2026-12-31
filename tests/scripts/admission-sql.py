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


def sql(command, *, error=False, name=None):
    env = dict(os.environ)
    if name:
        env["PGAPPNAME"] = name
    result = subprocess.run(PSQL + ["-c", command], env=env, text=True,
                            capture_output=True, timeout=10)
    if error:
        assert result.returncode != 0, "Expected PostgreSQL error"
        return result.stderr
    assert result.returncode == 0, result.stderr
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
subprocess.run(PSQL + ["-f", "migrations/600-shared-admission.sql"], check=True, timeout=20)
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

# Simulate counters from the preceding UTC hour/day without manipulating the
# server clock; new windows have their own rows, and late cleanup preserves current ones.
reset()
sql(f"""
 INSERT INTO {SCHEMA}.hourly_count VALUES ('check',date_trunc('hour',clock_timestamp(),'UTC')-interval '1 hour',3);
 INSERT INTO {SCHEMA}.daily_count VALUES ('nexus',(clock_timestamp() AT TIME ZONE 'UTC')::date-1,10);
""")
exactly([reserve(f"new-window-{i}") for i in range(8)], 3)
sql(f"""
 DELETE FROM {SCHEMA}.hourly_count WHERE hour < date_trunc('hour',clock_timestamp(),'UTC')-interval '2 days';
 DELETE FROM {SCHEMA}.daily_count WHERE day < (clock_timestamp() AT TIME ZONE 'UTC')::date-2;
""")
assert sql(reserve("still-closed")) == "denied"
assert sql(f"SELECT count(*) FROM {SCHEMA}.hourly_count") == "2"
assert sql(f"SELECT count(*) FROM {SCHEMA}.daily_count") == "2"

# Hold a real counter row in another connection; lock timeout is an error,
# not a grant, and the transaction creates no receipt.
reset()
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
print("SQL migration, contention, missing-row, lock timeout, privileges and negative control passed")

# One-minute contention sample on a single provider/day row. Each sample
# includes local psql process/connection overhead and only fictional costs.
reset(hour=1000000, day=1000000)
end = time.monotonic() + 60
def measure(worker):
    durations = []
    i = 0
    while time.monotonic() < end:
        start = time.monotonic()
        result = sql(reserve(f"measure-{worker}-{i}"))
        assert result == "granted", result
        durations.append((time.monotonic()-start)*1000)
        i += 1
    return durations
measurement_start = time.monotonic()
with ThreadPoolExecutor(max_workers=8) as pool:
    samples = [value for group in pool.map(measure, range(8)) for value in group]
elapsed = time.monotonic() - measurement_start
percentiles = quantiles(samples, n=100)
Path("admission-synthetic-measurement.json").write_text(json.dumps({
    "scope": "synthetic PostgreSQL service, local psql process/connection included",
    "workers": 8, "seconds": elapsed, "grants": len(samples),
    "grants_per_second": len(samples)/elapsed, "p95_ms": percentiles[94], "p99_ms": percentiles[98]
}, indent=2))
