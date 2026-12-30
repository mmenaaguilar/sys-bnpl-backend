CREATE TABLE auth.accounts (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('customer', 'admin')),
  created_at timestamptz NOT NULL,
  name text,
  dni text UNIQUE,
  password_hash text,
  CHECK ((name IS NULL) = (dni IS NULL))
);

CREATE TABLE auth.identities (
  provider text NOT NULL,
  subject text NOT NULL,
  account_id text NOT NULL REFERENCES auth.accounts,
  PRIMARY KEY (provider, subject),
  UNIQUE (account_id, provider)
);

CREATE TABLE auth.login_codes (
  email text PRIMARY KEY,
  hash text,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL,
  sent_at timestamptz[] NOT NULL
);

CREATE TABLE auth.password_attempts (
  email text PRIMARY KEY,
  dates timestamptz[] NOT NULL
);

CREATE TABLE auth.sessions (
  token_hash text PRIMARY KEY,
  account_id text NOT NULL REFERENCES auth.accounts,
  opened_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX ON auth.sessions (account_id);
