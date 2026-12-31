-- Local migration only. No policy values, roles, connection or activation.
-- Writer must have a short independent statement/network timeout. All functions
-- use the database clock and lock only the affected rows/operation.
BEGIN;
CREATE SCHEMA mch_admission;
CREATE TYPE mch_admission.route AS ENUM (
  'transcription_secret', 'check', 'summary', 'helper_email',
  'helper_invite', 'helper_confirm', 'helper_status', 'check_astra', 'summary_astra'
);
CREATE TYPE mch_admission.provider AS ENUM ('nexus', 'astra', 'astra_summary', 'openai', 'resend');
CREATE DOMAIN mch_admission.opaque_key AS text CHECK (VALUE ~ '^[a-f0-9]{64}$');
CREATE TYPE mch_admission.decision AS ENUM ('granted', 'denied', 'duplicate', 'unavailable');

-- Policy is supplied privately by the operator. The future writer role may
-- read these rows but must not be allowed to change them.
CREATE TABLE mch_admission.route_policy (
  route mch_admission.route PRIMARY KEY,
  hourly_limit integer NOT NULL CHECK (hourly_limit > 0),
  rate_limit integer CHECK (rate_limit > 0),
  window_ms integer CHECK (window_ms > 0),
  CHECK ((route IN ('check_astra', 'summary_astra') AND rate_limit IS NULL AND window_ms IS NULL)
      OR (route NOT IN ('check_astra', 'summary_astra') AND rate_limit IS NOT NULL AND window_ms IS NOT NULL))
);
CREATE TABLE mch_admission.daily_policy (
  provider mch_admission.provider PRIMARY KEY,
  maximum_units bigint NOT NULL CHECK (maximum_units > 0)
);

CREATE TABLE mch_admission.rate_window (
  route mch_admission.route NOT NULL,
  scope text NOT NULL CHECK (scope IN ('ip', 'token')),
  identity mch_admission.opaque_key NOT NULL,
  times timestamptz[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (route, scope, identity)
);
CREATE INDEX rate_expiry ON mch_admission.rate_window (expires_at);

CREATE TABLE mch_admission.hourly_count (
  route mch_admission.route NOT NULL,
  hour timestamptz NOT NULL,
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  PRIMARY KEY (route, hour)
);
CREATE INDEX hour_expiry ON mch_admission.hourly_count (hour);

CREATE TABLE mch_admission.daily_count (
  provider mch_admission.provider NOT NULL,
  day date NOT NULL,
  reserved bigint NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  PRIMARY KEY (provider, day)
);
CREATE INDEX day_expiry ON mch_admission.daily_count (day);

CREATE TABLE mch_admission.receipt (
  operation mch_admission.opaque_key PRIMARY KEY,
  created_at timestamptz NOT NULL,
  route mch_admission.route NOT NULL,
  provider mch_admission.provider,
  units bigint CHECK (units >= 0),
  actual bigint CHECK (actual >= 0 AND actual <= CASE WHEN route = 'transcription_secret' AND provider = 'openai' THEN units::numeric * 3 ELSE units END),
  CHECK ((provider IS NULL AND units IS NULL AND actual IS NULL)
      OR (provider IS NOT NULL AND units IS NOT NULL))
);
CREATE INDEX receipt_expiry ON mch_admission.receipt (created_at);

-- Lock the opaque operation first. A duplicate grant must never authorize a
-- second external call, even if the original response was lost.
CREATE FUNCTION mch_admission.admit(
  p_operation mch_admission.opaque_key, p_route mch_admission.route,
  p_ip mch_admission.opaque_key, p_token mch_admission.opaque_key
) RETURNS mch_admission.decision
LANGUAGE plpgsql SET search_path = pg_catalog, mch_admission SET lock_timeout = '150ms'
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_limit integer;
  v_window integer;
  v_cutoff timestamptz;
  v_expiry timestamptz;
  v_ip timestamptz[];
  v_token timestamptz[];
BEGIN
  IF p_operation IS NULL OR p_ip IS NULL OR p_token IS NULL THEN RETURN 'denied'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_operation, 0));
  IF EXISTS (SELECT 1 FROM receipt WHERE operation = p_operation) THEN RETURN 'duplicate'; END IF;
  SELECT rate_limit, window_ms INTO v_limit, v_window FROM route_policy WHERE route = p_route;
  IF v_limit IS NULL OR v_window IS NULL THEN RETURN 'unavailable'; END IF;
  v_cutoff := v_now - v_window * interval '1 millisecond';
  v_expiry := v_now + v_window * interval '1 millisecond';

  -- Always lock IP then token. Empty inserted rows carry no admissions.
  INSERT INTO rate_window(route, scope, identity, expires_at)
    VALUES (p_route, 'ip', p_ip, v_expiry) ON CONFLICT DO NOTHING;
  SELECT times INTO v_ip FROM rate_window WHERE route=p_route AND scope='ip' AND identity=p_ip FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  INSERT INTO rate_window(route, scope, identity, expires_at)
    VALUES (p_route, 'token', p_token, v_expiry) ON CONFLICT DO NOTHING;
  SELECT times INTO v_token FROM rate_window WHERE route=p_route AND scope='token' AND identity=p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  SELECT ARRAY(SELECT t FROM unnest(v_ip) t WHERE t > v_cutoff) INTO v_ip;
  SELECT ARRAY(SELECT t FROM unnest(v_token) t WHERE t > v_cutoff) INTO v_token;
  IF cardinality(v_ip) >= v_limit OR cardinality(v_token) >= v_limit THEN RETURN 'denied'; END IF;
  UPDATE rate_window SET times=array_append(v_ip,v_now), expires_at=greatest(expires_at,v_expiry)
    WHERE route=p_route AND scope='ip' AND identity=p_ip;
  UPDATE rate_window SET times=array_append(v_token,v_now), expires_at=greatest(expires_at,v_expiry)
    WHERE route=p_route AND scope='token' AND identity=p_token;
  INSERT INTO receipt(operation, created_at, route) VALUES (p_operation,v_now,p_route);
  RETURN 'granted';
END;
$$;

CREATE FUNCTION mch_admission.reserve(
  p_operation mch_admission.opaque_key, p_route mch_admission.route,
  p_provider mch_admission.provider, p_units bigint
) RETURNS mch_admission.decision
LANGUAGE plpgsql SET search_path = pg_catalog, mch_admission SET lock_timeout = '150ms'
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_hour timestamptz := date_trunc('hour', v_now, 'UTC');
  v_day date := (v_now AT TIME ZONE 'UTC')::date;
  v_hour_limit integer;
  v_daily_limit bigint;
  v_hour_count integer;
  v_day_count bigint;
BEGIN
  IF p_operation IS NULL OR p_route IS NULL OR p_provider IS NULL OR p_units IS NULL OR p_units < 0
    OR NOT (CASE p_route
      WHEN 'check' THEN p_provider = 'nexus'
      WHEN 'summary' THEN p_provider = 'nexus'
      WHEN 'check_astra' THEN p_provider = 'astra'
      WHEN 'summary_astra' THEN p_provider = 'astra_summary'
      WHEN 'transcription_secret' THEN p_provider = 'openai'
      ELSE p_provider = 'resend' END)
  THEN RETURN 'denied'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_operation, 0));
  IF EXISTS (SELECT 1 FROM receipt WHERE operation=p_operation) THEN RETURN 'duplicate'; END IF;
  SELECT hourly_limit INTO v_hour_limit FROM route_policy WHERE route=p_route;
  SELECT maximum_units INTO v_daily_limit FROM daily_policy WHERE provider=p_provider;
  IF v_hour_limit IS NULL OR v_daily_limit IS NULL THEN RETURN 'unavailable'; END IF;
  -- Both counters must pass under lock. Use subtraction to avoid bigint overflow.
  INSERT INTO hourly_count(route,hour) VALUES(p_route,v_hour) ON CONFLICT DO NOTHING;
  SELECT reserved INTO v_hour_count FROM hourly_count WHERE route=p_route AND hour=v_hour FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  INSERT INTO daily_count(provider,day) VALUES(p_provider,v_day) ON CONFLICT DO NOTHING;
  SELECT reserved INTO v_day_count FROM daily_count WHERE provider=p_provider AND day=v_day FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF v_hour_count >= v_hour_limit OR p_units > v_daily_limit - v_day_count THEN RETURN 'denied'; END IF;
  UPDATE hourly_count SET reserved=reserved+1 WHERE route=p_route AND hour=v_hour;
  UPDATE daily_count SET reserved=reserved+p_units WHERE provider=p_provider AND day=v_day;
  INSERT INTO receipt(operation,created_at,route,provider,units) VALUES(p_operation,v_now,p_route,p_provider,p_units);
  RETURN 'granted';
END;
$$;

-- Settlement requires confirmed actual usage. No release for unknown usage;
-- the original reservation remains authoritative. Repeated settlement is inert.
CREATE FUNCTION mch_admission.settle(p_operation mch_admission.opaque_key, p_actual bigint)
RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, mch_admission SET lock_timeout = '150ms'
AS $$
DECLARE
  v_receipt receipt%ROWTYPE;
BEGIN
  IF p_operation IS NULL OR p_actual IS NULL OR p_actual < 0 THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_operation,0));
  SELECT * INTO v_receipt FROM receipt WHERE operation=p_operation FOR UPDATE;
  IF NOT FOUND OR v_receipt.provider IS NULL OR v_receipt.actual IS NOT NULL OR p_actual > (CASE WHEN v_receipt.route = 'transcription_secret' AND v_receipt.provider = 'openai' THEN v_receipt.units::numeric * 3 ELSE v_receipt.units END)
    THEN RETURN false; END IF;
  UPDATE daily_count SET reserved=reserved-(v_receipt.units-p_actual)
    WHERE provider=v_receipt.provider AND day=(v_receipt.created_at AT TIME ZONE 'UTC')::date;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE receipt SET actual=p_actual WHERE operation=p_operation;
  RETURN true;
END;
$$;

-- No automatic cleanup job is provisioned. A future authorized maintenance
-- worker can use indexed, bounded batches against the expiry columns above.
-- Keep hour/day counters at least two days after their UTC window ends.
-- Receipts must outlive every possible operation retry. The local fake models
-- a 30-day operation retention window; expired operation IDs must not be reused.
REVOKE ALL ON SCHEMA mch_admission FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA mch_admission FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA mch_admission FROM PUBLIC;
COMMIT;
