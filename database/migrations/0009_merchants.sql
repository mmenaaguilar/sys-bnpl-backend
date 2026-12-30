CREATE TABLE merchants.merchants (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  owner_id text,
  name text NOT NULL,
  return_origins text[] NOT NULL,
  webhook_url text NOT NULL,
  encrypted_webhook_secret text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  key_hint text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'active', 'suspended')),
  created_at timestamptz NOT NULL
);

CREATE INDEX ON merchants.merchants (owner_id, sequence);
