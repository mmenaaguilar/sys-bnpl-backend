CREATE SCHEMA accounting;

CREATE FUNCTION accounting.reject_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Un asiento no se edita ni se borra.';
END $$;

CREATE TABLE accounting.entries (
    sequence bigint NOT NULL,
    id text NOT NULL,
    date timestamp with time zone NOT NULL,
    concept text NOT NULL,
    reference text NOT NULL
);

ALTER TABLE accounting.entries ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME accounting.entries_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE accounting.lines (
    entry_id text NOT NULL,
    "position" integer NOT NULL,
    account text NOT NULL,
    side text NOT NULL,
    amount_cents bigint NOT NULL,
    currency text NOT NULL,
    CONSTRAINT lines_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT lines_side_check CHECK ((side = ANY (ARRAY['debit'::text, 'credit'::text])))
);

ALTER TABLE ONLY accounting.entries
    ADD CONSTRAINT entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY accounting.entries
    ADD CONSTRAINT entries_reference_key UNIQUE (reference);

ALTER TABLE ONLY accounting.lines
    ADD CONSTRAINT lines_pkey PRIMARY KEY (entry_id, "position");

CREATE TRIGGER entries_are_final BEFORE DELETE OR UPDATE ON accounting.entries FOR EACH ROW EXECUTE FUNCTION accounting.reject_change();

CREATE TRIGGER lines_are_final BEFORE DELETE OR UPDATE ON accounting.lines FOR EACH ROW EXECUTE FUNCTION accounting.reject_change();

ALTER TABLE ONLY accounting.lines
    ADD CONSTRAINT lines_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES accounting.entries(id);
