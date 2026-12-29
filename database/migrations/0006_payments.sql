CREATE TABLE payments.payments (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  reference text PRIMARY KEY,
  customer_id text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL,
  return_url text NOT NULL,
  paid_by text
);

CREATE TABLE payments.attempts (
  id text PRIMARY KEY,
  reference text NOT NULL REFERENCES payments.payments,
  position integer NOT NULL,
  method text NOT NULL,
  amount_cents bigint NOT NULL,
  amount_currency text NOT NULL,
  charge_cents bigint NOT NULL,
  charge_currency text NOT NULL,
  exchange_rate integer,
  status text NOT NULL CHECK (status IN (
    'created', 'processing', 'uncertain', 'approved', 'rejected', 'closed'
  )),
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  checked_at timestamptz,
  gateway_code text,
  payment_url text,
  reason text,
  refund_id text,
  UNIQUE (reference, position),
  CHECK ((exchange_rate IS NULL) = (amount_currency = charge_currency))
);

CREATE UNIQUE INDEX one_open_attempt ON payments.attempts (reference)
  WHERE status IN ('created', 'processing', 'uncertain');

CREATE TABLE payments.refunds (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  reference text NOT NULL REFERENCES payments.payments,
  attempt_id text NOT NULL UNIQUE REFERENCES payments.attempts,
  method text NOT NULL,
  charge_code text NOT NULL,
  charge_cents bigint NOT NULL,
  charge_currency text NOT NULL,
  amount_cents bigint NOT NULL,
  amount_currency text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('return', 'unapplied-charge')),
  reason text NOT NULL,
  requested_at timestamptz NOT NULL,
  status text NOT NULL
    CHECK (status IN ('requested', 'processing', 'completed', 'failed')),
  failures integer NOT NULL,
  refund_code text,
  failure_reason text
);

CREATE INDEX ON payments.refunds (reference);
CREATE INDEX ON payments.refunds (sequence) WHERE status <> 'completed';

CREATE TABLE payments.webhooks (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  method text NOT NULL,
  event_id text NOT NULL,
  attempt_id text NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (method, event_id)
);

CREATE INDEX ON payments.webhooks (attempt_id);
