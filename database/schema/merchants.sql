CREATE SCHEMA merchants;

CREATE TABLE merchants.collaborators (
    merchant_id text NOT NULL,
    account_id text NOT NULL,
    added_at timestamp with time zone NOT NULL
);

CREATE TABLE merchants.invitations (
    id text NOT NULL,
    merchant_id text NOT NULL,
    email text NOT NULL,
    invited_by text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE merchants.merchants (
    sequence bigint NOT NULL,
    id text NOT NULL,
    owner_id text,
    name text NOT NULL,
    return_origins text[] NOT NULL,
    webhook_url text NOT NULL,
    encrypted_webhook_secret text NOT NULL,
    key_hash text NOT NULL,
    key_hint text NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    ruc text,
    legal_name text,
    address text,
    phone text,
    CONSTRAINT merchants_check CHECK ((num_nulls(ruc, legal_name, address, phone) = ANY (ARRAY[0, 4]))),
    CONSTRAINT merchants_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'closed'::text])))
);

ALTER TABLE merchants.merchants ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME merchants.merchants_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE merchants.notices (
    sequence bigint NOT NULL,
    id text NOT NULL,
    merchant_id text NOT NULL,
    order_id text NOT NULL,
    merchant_order_id text NOT NULL,
    type text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    failures integer NOT NULL,
    next_attempt_at timestamp with time zone NOT NULL,
    delivered_at timestamp with time zone,
    CONSTRAINT notices_type_check CHECK ((type = ANY (ARRAY['order.approved'::text, 'order.cancelled'::text])))
);

ALTER TABLE merchants.notices ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME merchants.notices_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE merchants.orders (
    sequence bigint NOT NULL,
    id text NOT NULL,
    merchant_id text NOT NULL,
    merchant_order_id text NOT NULL,
    amount_cents bigint NOT NULL,
    currency text NOT NULL,
    description text NOT NULL,
    success_url text NOT NULL,
    cancel_url text NOT NULL,
    commission_percent integer NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT orders_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'cancelled'::text, 'returned'::text])))
);

ALTER TABLE merchants.orders ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME merchants.orders_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE merchants.settlements (
    sequence bigint NOT NULL,
    id text NOT NULL,
    merchant_id text NOT NULL,
    order_id text NOT NULL,
    merchant_order_id text NOT NULL,
    type text NOT NULL,
    amount_cents bigint NOT NULL,
    commission_cents bigint NOT NULL,
    net_cents bigint NOT NULL,
    currency text NOT NULL,
    date timestamp with time zone NOT NULL,
    CONSTRAINT settlements_check CHECK ((amount_cents = (commission_cents + net_cents))),
    CONSTRAINT settlements_type_check CHECK ((type = ANY (ARRAY['payment'::text, 'return'::text])))
);

ALTER TABLE merchants.settlements ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME merchants.settlements_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE ONLY merchants.collaborators
    ADD CONSTRAINT collaborators_pkey PRIMARY KEY (merchant_id, account_id);

ALTER TABLE ONLY merchants.invitations
    ADD CONSTRAINT invitations_merchant_id_email_key UNIQUE (merchant_id, email);

ALTER TABLE ONLY merchants.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY merchants.merchants
    ADD CONSTRAINT merchants_key_hash_key UNIQUE (key_hash);

ALTER TABLE ONLY merchants.merchants
    ADD CONSTRAINT merchants_pkey PRIMARY KEY (id);

ALTER TABLE ONLY merchants.notices
    ADD CONSTRAINT notices_pkey PRIMARY KEY (id);

ALTER TABLE ONLY merchants.orders
    ADD CONSTRAINT orders_merchant_id_merchant_order_id_key UNIQUE (merchant_id, merchant_order_id);

ALTER TABLE ONLY merchants.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY merchants.settlements
    ADD CONSTRAINT settlements_order_id_type_key UNIQUE (order_id, type);

ALTER TABLE ONLY merchants.settlements
    ADD CONSTRAINT settlements_pkey PRIMARY KEY (id);

CREATE INDEX collaborators_account_id_idx ON merchants.collaborators USING btree (account_id);

CREATE INDEX merchants_owner_id_sequence_idx ON merchants.merchants USING btree (owner_id, sequence);

CREATE INDEX merchants_ruc_idx ON merchants.merchants USING btree (ruc);

CREATE INDEX notices_order_id_idx ON merchants.notices USING btree (order_id);

CREATE INDEX notices_to_send ON merchants.notices USING btree (next_attempt_at) WHERE (delivered_at IS NULL);

CREATE INDEX orders_merchant_id_sequence_idx ON merchants.orders USING btree (merchant_id, sequence);

CREATE INDEX settlements_merchant_id_sequence_idx ON merchants.settlements USING btree (merchant_id, sequence);

ALTER TABLE ONLY merchants.collaborators
    ADD CONSTRAINT collaborators_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants.merchants(id);

ALTER TABLE ONLY merchants.invitations
    ADD CONSTRAINT invitations_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants.merchants(id);

ALTER TABLE ONLY merchants.notices
    ADD CONSTRAINT notices_order_id_fkey FOREIGN KEY (order_id) REFERENCES merchants.orders(id);

ALTER TABLE ONLY merchants.settlements
    ADD CONSTRAINT settlements_order_id_fkey FOREIGN KEY (order_id) REFERENCES merchants.orders(id);
