CREATE SCHEMA risk;

CREATE TABLE risk.movements (
    customer_id text NOT NULL,
    "position" integer NOT NULL,
    type text NOT NULL,
    purchase_id text NOT NULL,
    installment integer,
    points integer NOT NULL,
    date timestamp with time zone NOT NULL,
    CONSTRAINT movements_type_check CHECK ((type = ANY (ARRAY['completed'::text, 'late'::text, 'returned'::text, 'loss'::text])))
);

CREATE TABLE risk.profiles (
    customer_id text NOT NULL,
    credit_limit_cents bigint NOT NULL,
    currency text NOT NULL,
    waiting_since timestamp with time zone,
    block_reason text,
    CONSTRAINT profiles_block_reason_check CHECK ((block_reason = ANY (ARRAY['overdue'::text, 'credit-loss'::text])))
);

CREATE TABLE risk.reservations (
    customer_id text NOT NULL,
    purchase_id text NOT NULL,
    "position" integer NOT NULL,
    amount_cents bigint NOT NULL,
    currency text NOT NULL
);

ALTER TABLE ONLY risk.movements
    ADD CONSTRAINT movements_pkey PRIMARY KEY (customer_id, "position");

ALTER TABLE ONLY risk.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (customer_id);

ALTER TABLE ONLY risk.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (customer_id, purchase_id);

ALTER TABLE ONLY risk.movements
    ADD CONSTRAINT movements_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES risk.profiles(customer_id);

ALTER TABLE ONLY risk.reservations
    ADD CONSTRAINT reservations_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES risk.profiles(customer_id);
