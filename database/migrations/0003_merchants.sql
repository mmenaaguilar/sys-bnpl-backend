CREATE TABLE merchants.orders (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  merchant_id text NOT NULL,
  merchant_order_id text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL,
  description text NOT NULL,
  success_url text NOT NULL,
  cancel_url text NOT NULL,
  commission_percent integer NOT NULL,
  status text NOT NULL
    CHECK (status IN ('pending', 'approved', 'cancelled', 'returned')),
  created_at timestamptz NOT NULL,
  UNIQUE (merchant_id, merchant_order_id)
);

CREATE TABLE merchants.settlements (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  merchant_id text NOT NULL,
  order_id text NOT NULL REFERENCES merchants.orders,
  merchant_order_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('payment', 'return')),
  amount_cents bigint NOT NULL,
  commission_cents bigint NOT NULL,
  net_cents bigint NOT NULL,
  currency text NOT NULL,
  date timestamptz NOT NULL,
  UNIQUE (order_id, type),
  CHECK (amount_cents = commission_cents + net_cents)
);

CREATE INDEX ON merchants.settlements (merchant_id, sequence);

CREATE TABLE merchants.notices (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  merchant_id text NOT NULL,
  order_id text NOT NULL REFERENCES merchants.orders,
  merchant_order_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('order.approved', 'order.cancelled')),
  created_at timestamptz NOT NULL,
  failures integer NOT NULL,
  next_attempt_at timestamptz NOT NULL,
  delivered_at timestamptz
);

CREATE INDEX ON merchants.notices (sequence) WHERE delivered_at IS NULL;
