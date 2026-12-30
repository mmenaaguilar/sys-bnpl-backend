CREATE TABLE credits.credits (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  customer_id text NOT NULL,
  merchant_id text NOT NULL,
  merchant_name text NOT NULL,
  order_id text NOT NULL UNIQUE,
  description text NOT NULL,
  total_cents bigint NOT NULL CHECK (total_cents > 0),
  currency text NOT NULL,
  installment_due_days integer[] NOT NULL,
  late_fee_cents bigint NOT NULL,
  max_late_fee_cents bigint NOT NULL,
  write_off_after_days integer NOT NULL,
  status text NOT NULL CHECK (status IN (
    'pending', 'active', 'overdue', 'paid', 'written-off', 'returned', 'cancelled'
  )),
  created_at timestamptz NOT NULL,
  closed_at timestamptz
);

CREATE INDEX ON credits.credits (customer_id, sequence);
CREATE INDEX ON credits.credits (sequence)
  WHERE status IN ('pending', 'active', 'overdue', 'written-off');
CREATE INDEX ON credits.credits (closed_at) WHERE closed_at IS NOT NULL;

CREATE TABLE credits.installments (
  credit_id text NOT NULL REFERENCES credits.credits,
  number integer NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  late_fee_cents bigint NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL
    CHECK (status IN ('pending', 'overdue', 'paid', 'cancelled')),
  paid_at timestamptz,
  reminders text[] NOT NULL,
  PRIMARY KEY (credit_id, number)
);
