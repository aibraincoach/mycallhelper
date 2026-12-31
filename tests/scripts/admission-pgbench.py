"""Synthetic persistent-connection benchmark on the disposable CI service."""
import json
import math
import os
from pathlib import Path
import re
import subprocess
import time

EXPECTED_ENV = {"PGHOST":"127.0.0.1", "PGPORT":"5432", "PGUSER":"postgres",
                "PGDATABASE":"admission_test", "PGPASSWORD":"synthetic-ci-password"}
CONTAINER = os.environ.get("MCH_POSTGRES_CONTAINER", "")
if os.environ.get("MCH_DISPOSABLE_ADMISSION_DB") != "1" or any(
    os.environ.get(key) != value for key, value in EXPECTED_ENV.items()
) or not re.fullmatch(r"[0-9a-f]{64}", CONTAINER):
    raise SystemExit("Only the explicitly disposable CI PostgreSQL service is allowed")
DB_ENV = {key:value for key,value in os.environ.items() if not key.startswith("PG")}
DB_ENV.update(EXPECTED_ENV)


def checked(command, **kwargs):
    result = subprocess.run(command, text=True, capture_output=True, timeout=40, **kwargs)
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def sql(command):
    return checked(["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-c",command], env=DB_ENV)


assert checked(["docker","inspect","--format","{{.Config.Image}}",CONTAINER]) == "postgres:16"
assert sql("SELECT current_database() || ':' || current_user") == "admission_test:postgres"
script = r"""
\set seq :seq + 1
\set provider_index (:client_id % 4) * :spread
SELECT 1 / CASE WHEN mch_admission.reserve(
  encode(sha256(convert_to(:profile::text || ':' || :client_id::text || ':' || :seq::text, 'UTF8')), 'hex'),
  (CASE :provider_index::integer WHEN 0 THEN 'check' WHEN 1 THEN 'check_astra' WHEN 2 THEN 'transcription_secret' ELSE 'helper_email' END)::mch_admission.route,
  (CASE :provider_index::integer WHEN 0 THEN 'nexus' WHEN 1 THEN 'astra' WHEN 2 THEN 'openai' ELSE 'resend' END)::mch_admission.provider,
  1
) = 'granted' THEN 1 ELSE 0 END;
"""
checked(["docker","exec","-i",CONTAINER,"sh","-c","cat > /tmp/mch-admission-bench.sql"], input=script)


def reset():
    sql("""
      TRUNCATE mch_admission.receipt, mch_admission.hourly_count, mch_admission.daily_count;
      UPDATE mch_admission.route_policy SET hourly_limit=10000000;
      UPDATE mch_admission.daily_policy SET maximum_units=1000000000;
      INSERT INTO mch_admission.hourly_count
        SELECT route,date_trunc('hour',clock_timestamp(),'UTC'),0 FROM mch_admission.route_policy;
      INSERT INTO mch_admission.daily_count
        SELECT provider,(clock_timestamp() AT TIME ZONE 'UTC')::date,0 FROM mch_admission.daily_policy;
    """)


def percentile(values, pct):
    return values[max(0, math.ceil(len(values)*pct)-1)] if values else None


profiles = [(8,0), (32,0), (64,0), (32,1)]
metrics = []
for profile, (clients, spread) in enumerate(profiles):
    reset()
    prefix = f"/tmp/mch-admission-pgbench-{profile}"
    command = ["docker","exec","-e","PGPASSWORD=synthetic-ci-password",CONTAINER,
               "pgbench","-h","127.0.0.1","-U","postgres",
               "-n","-M","prepared","-c",str(clients),"-j",str(min(clients,4)),
               "-T","15","-l",f"--log-prefix={prefix}","--max-tries=1","--failures-detailed",
               "-D","seq=0","-D",f"profile={profile}","-D",f"spread={spread}",
               "-f","/tmp/mch-admission-bench.sql","admission_test"]
    started = time.monotonic()
    result = subprocess.run(command, text=True, capture_output=True, timeout=40)
    elapsed = time.monotonic() - started
    logs = checked(["docker","exec",CONTAINER,"sh","-c",f"cat {prefix}.*"])
    values = []
    failed_transactions = 0
    completing_clients = set()
    for line in logs.splitlines():
        fields = line.split()
        assert len(fields) >= 6, "Unexpected pgbench log format"
        if fields[2].isdigit():
            values.append(int(fields[2])/1000)
            completing_clients.add(int(fields[0]))
        else:
            assert fields[2] in ("failed","serialization","deadlock","skipped"), fields[2]
            failed_transactions += 1
    values.sort()
    errors = [line for line in result.stderr.splitlines() if "ERROR:" in line or "FATAL:" in line]
    lock_timeouts = sum("lock timeout" in line for line in errors)
    other_errors = len(errors)-lock_timeouts
    aborted_lines = [line for line in result.stderr.splitlines() if "aborted" in line]
    aborted_ids = sorted({int(match.group(1)) for line in aborted_lines
                          if (match := re.search(r"client (\d+)", line))})
    assert other_errors == 0, result.stderr
    assert result.returncode == 0 or lock_timeouts, result.stderr
    grants = int(sql("SELECT count(*) FROM mch_admission.receipt"))
    count = int(sql("SELECT coalesce(sum(reserved),0) FROM mch_admission.daily_count"))
    active = int(sql("SELECT count(*) FROM mch_admission.daily_count WHERE reserved>0"))
    assert grants == len(values) == count, "Logged transactions and grants disagree"
    assert active == (4 if spread else 1), "Unexpected provider distribution"
    tps = re.search(r"^tps = ([\d.]+)", result.stdout, re.MULTILINE)
    assert tps and grants > 0, "pgbench produced no throughput result"
    metrics.append({
        "requested_clients":clients,"provider_rows":4 if spread else 1,
        "completing_clients":len(completing_clients),
        "sustained_fixed_client_profile":not lock_timeouts and not aborted_lines and len(completing_clients)==clients,
        "seconds_wall":elapsed,"grants":grants,
        "pgbench_tps_excluding_initial_connection":float(tps.group(1)),
        "wall_grants_per_second":grants/elapsed,
        "successful_p50_ms":percentile(values,0.50),"successful_p95_ms":percentile(values,0.95),"successful_p99_ms":percentile(values,0.99),
        "lock_timeouts":lock_timeouts,"other_errors":other_errors,"failed_transactions":failed_transactions,
        "aborted_client_lines":len(aborted_lines),"aborted_client_ids":aborted_ids
    })

Path("admission-pgbench-measurement.json").write_text(json.dumps({
    "scope":"GitHub runner PostgreSQL service; persistent prepared calls; synthetic policy; no paid provider",
    "profiles":metrics
},indent=2))
print("All synthetic persistent-connection measurement profiles recorded")
