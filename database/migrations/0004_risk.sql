CREATE TABLE risk.profiles (
  customer_id text PRIMARY KEY,
  credit_limit_cents bigint NOT NULL,
  currency text NOT NULL,
  waiting_since timestamptz,
  block_reason text CHECK (block_reason IN ('overdue', 'credit-loss'))
);

CREATE TABLE risk.reservations (
  customer_id text NOT NULL REFERENCES risk.profiles,
  purchase_id text NOT NULL,
  position integer NOT NULL,
  amount_cents bigint NOT NULL,
  currency text NOT NULL,
  PRIMARY KEY (customer_id, purchase_id)
);

CREATE TABLE risk.movements (
  customer_id text NOT NULL REFERENCES risk.profiles,
  position integer NOT NULL,
  type text NOT NULL
    CHECK (type IN ('completed', 'late', 'returned', 'loss')),
  purchase_id text NOT NULL,
  installment integer,
  points integer NOT NULL,
  date timestamptz NOT NULL,
  PRIMARY KEY (customer_id, position)
);
