CREATE SCHEMA payments;

CREATE TABLE payments.attempts (
    id text NOT NULL,
    reference text NOT NULL,
    "position" integer NOT NULL,
    method text NOT NULL,
    amount_cents bigint NOT NULL,
    amount_currency text NOT NULL,
    charge_cents bigint NOT NULL,
    charge_currency text NOT NULL,
    exchange_rate integer,
    status text NOT NULL,
    started_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    checked_at timestamp with time zone,
    gateway_code text,
    payment_url text,
    reason text,
    refund_id text,
    CONSTRAINT attempts_check CHECK (((exchange_rate IS NULL) = (amount_currency = charge_currency))),
    CONSTRAINT attempts_status_check CHECK ((status = ANY (ARRAY['created'::text, 'processing'::text, 'uncertain'::text, 'approved'::text, 'rejected'::text, 'closed'::text])))
);

CREATE TABLE payments.payments (
    sequence bigint NOT NULL,
    reference text NOT NULL,
    customer_id text NOT NULL,
    amount_cents bigint NOT NULL,
    currency text NOT NULL,
    return_url text NOT NULL,
    paid_by text,
    applied_at timestamp with time zone,
    CONSTRAINT payments_amount_cents_check CHECK ((amount_cents > 0))
);

ALTER TABLE payments.payments ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME payments.payments_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE payments.refunds (
    sequence bigint NOT NULL,
    id text NOT NULL,
    reference text NOT NULL,
    attempt_id text NOT NULL,
    method text NOT NULL,
    charge_code text NOT NULL,
    charge_cents bigint NOT NULL,
    charge_currency text NOT NULL,
    amount_cents bigint NOT NULL,
    amount_currency text NOT NULL,
    kind text NOT NULL,
    reason text NOT NULL,
    requested_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    failures integer NOT NULL,
    refund_code text,
    failure_reason text,
    applied_at timestamp with time zone,
    CONSTRAINT refunds_kind_check CHECK ((kind = ANY (ARRAY['return'::text, 'unapplied-charge'::text]))),
    CONSTRAINT refunds_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'processing'::text, 'completed'::text, 'failed'::text])))
);

ALTER TABLE payments.refunds ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME payments.refunds_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE payments.webhooks (
    sequence bigint NOT NULL,
    method text NOT NULL,
    event_id text NOT NULL,
    attempt_id text NOT NULL,
    received_at timestamp with time zone NOT NULL
);

ALTER TABLE payments.webhooks ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME payments.webhooks_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE ONLY payments.attempts
    ADD CONSTRAINT attempts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY payments.attempts
    ADD CONSTRAINT attempts_reference_position_key UNIQUE (reference, "position");

ALTER TABLE ONLY payments.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (reference);

ALTER TABLE ONLY payments.refunds
    ADD CONSTRAINT refunds_attempt_id_key UNIQUE (attempt_id);

ALTER TABLE ONLY payments.refunds
    ADD CONSTRAINT refunds_pkey PRIMARY KEY (id);

ALTER TABLE ONLY payments.webhooks
    ADD CONSTRAINT webhooks_pkey PRIMARY KEY (method, event_id);

CREATE UNIQUE INDEX one_open_attempt ON payments.attempts USING btree (reference) WHERE (status = ANY (ARRAY['created'::text, 'processing'::text, 'uncertain'::text]));

CREATE INDEX payments_to_apply ON payments.payments USING btree (reference) WHERE ((paid_by IS NOT NULL) AND (applied_at IS NULL));

CREATE INDEX refunds_reference_idx ON payments.refunds USING btree (reference);

CREATE INDEX refunds_to_apply ON payments.refunds USING btree (id) WHERE ((status = 'completed'::text) AND (kind = 'return'::text) AND (applied_at IS NULL));

CREATE INDEX refunds_to_send ON payments.refunds USING btree (id) WHERE (status <> 'completed'::text);

CREATE INDEX webhooks_attempt_id_idx ON payments.webhooks USING btree (attempt_id);

ALTER TABLE ONLY payments.attempts
    ADD CONSTRAINT attempts_reference_fkey FOREIGN KEY (reference) REFERENCES payments.payments(reference);

ALTER TABLE ONLY payments.refunds
    ADD CONSTRAINT refunds_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES payments.attempts(id);

ALTER TABLE ONLY payments.refunds
    ADD CONSTRAINT refunds_reference_fkey FOREIGN KEY (reference) REFERENCES payments.payments(reference);
