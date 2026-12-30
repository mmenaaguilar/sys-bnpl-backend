CREATE SCHEMA auth;

CREATE TABLE auth.accounts (
    id text NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    name text,
    dni text,
    password_hash text,
    CONSTRAINT accounts_check CHECK (((name IS NULL) = (dni IS NULL)))
);

CREATE TABLE auth.identities (
    provider text NOT NULL,
    subject text NOT NULL,
    account_id text NOT NULL
);

CREATE TABLE auth.login_codes (
    email text NOT NULL,
    hash text,
    expires_at timestamp with time zone NOT NULL,
    attempts integer NOT NULL,
    sent_at timestamp with time zone[] NOT NULL
);

CREATE TABLE auth.password_attempts (
    email text NOT NULL,
    dates timestamp with time zone[] NOT NULL
);

CREATE TABLE auth.roles (
    name text NOT NULL,
    description text NOT NULL
);

CREATE TABLE auth.sessions (
    token_hash text NOT NULL,
    account_id text NOT NULL,
    opened_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

ALTER TABLE ONLY auth.accounts
    ADD CONSTRAINT accounts_dni_key UNIQUE (dni);

ALTER TABLE ONLY auth.accounts
    ADD CONSTRAINT accounts_email_key UNIQUE (email);

ALTER TABLE ONLY auth.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_account_id_provider_key UNIQUE (account_id, provider);

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_pkey PRIMARY KEY (provider, subject);

ALTER TABLE ONLY auth.login_codes
    ADD CONSTRAINT login_codes_pkey PRIMARY KEY (email);

ALTER TABLE ONLY auth.password_attempts
    ADD CONSTRAINT password_attempts_pkey PRIMARY KEY (email);

ALTER TABLE ONLY auth.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (name);

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (token_hash);

CREATE INDEX login_codes_expires_at_idx ON auth.login_codes USING btree (expires_at);

CREATE INDEX sessions_account_id_idx ON auth.sessions USING btree (account_id);

CREATE INDEX sessions_expires_at_idx ON auth.sessions USING btree (expires_at);

ALTER TABLE ONLY auth.accounts
    ADD CONSTRAINT accounts_role_fkey FOREIGN KEY (role) REFERENCES auth.roles(name);

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.accounts(id);

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.accounts(id);
