CREATE SCHEMA credits;

CREATE TABLE credits.credits (
    sequence bigint NOT NULL,
    id text NOT NULL,
    customer_id text NOT NULL,
    merchant_id text NOT NULL,
    merchant_name text NOT NULL,
    order_id text NOT NULL,
    description text NOT NULL,
    total_cents bigint NOT NULL,
    currency text NOT NULL,
    installment_due_days integer[] NOT NULL,
    late_fee_cents bigint NOT NULL,
    max_late_fee_cents bigint NOT NULL,
    write_off_after_days integer NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    closed_at timestamp with time zone,
    CONSTRAINT credits_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'overdue'::text, 'paid'::text, 'written-off'::text, 'returned'::text, 'cancelled'::text]))),
    CONSTRAINT credits_total_cents_check CHECK ((total_cents > 0))
);

ALTER TABLE credits.credits ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME credits.credits_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE credits.installments (
    credit_id text NOT NULL,
    number integer NOT NULL,
    amount_cents bigint NOT NULL,
    late_fee_cents bigint NOT NULL,
    due_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    paid_at timestamp with time zone,
    reminders text[] NOT NULL,
    CONSTRAINT installments_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT installments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'overdue'::text, 'paid'::text, 'cancelled'::text])))
);

ALTER TABLE ONLY credits.credits
    ADD CONSTRAINT credits_order_id_key UNIQUE (order_id);

ALTER TABLE ONLY credits.credits
    ADD CONSTRAINT credits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY credits.installments
    ADD CONSTRAINT installments_pkey PRIMARY KEY (credit_id, number);

CREATE INDEX credits_active ON credits.credits USING btree (sequence) WHERE (status = ANY (ARRAY['active'::text, 'overdue'::text]));

CREATE INDEX credits_customer_id_sequence_idx ON credits.credits USING btree (customer_id, sequence);

CREATE INDEX credits_not_started ON credits.credits USING btree (created_at) WHERE (status = 'pending'::text);

CREATE INDEX installments_unpaid ON credits.installments USING btree (due_at) WHERE (status = ANY (ARRAY['pending'::text, 'overdue'::text]));

ALTER TABLE ONLY credits.installments
    ADD CONSTRAINT installments_credit_id_fkey FOREIGN KEY (credit_id) REFERENCES credits.credits(id);
