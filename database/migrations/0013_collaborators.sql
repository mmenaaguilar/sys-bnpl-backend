CREATE TABLE merchants.collaborators (
  merchant_id text NOT NULL REFERENCES merchants.merchants (id),
  account_id text NOT NULL,
  added_at timestamptz NOT NULL,
  PRIMARY KEY (merchant_id, account_id)
);

CREATE INDEX ON merchants.collaborators (account_id);

CREATE TABLE merchants.invitations (
  id text PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchants.merchants (id),
  email text NOT NULL,
  invited_by text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (merchant_id, email)
);
