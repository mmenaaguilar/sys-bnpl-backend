CREATE TABLE accounting.entries (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  id text PRIMARY KEY,
  date timestamptz NOT NULL,
  concept text NOT NULL,
  reference text NOT NULL UNIQUE
);

CREATE TABLE accounting.lines (
  entry_id text NOT NULL REFERENCES accounting.entries,
  position integer NOT NULL,
  account text NOT NULL,
  side text NOT NULL CHECK (side IN ('debit', 'credit')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL,
  PRIMARY KEY (entry_id, position)
);

CREATE FUNCTION accounting.reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Un asiento no se edita ni se borra.';
END $$;

CREATE TRIGGER entries_are_final BEFORE UPDATE OR DELETE ON accounting.entries
  FOR EACH ROW EXECUTE FUNCTION accounting.reject_change();
CREATE TRIGGER lines_are_final BEFORE UPDATE OR DELETE ON accounting.lines
  FOR EACH ROW EXECUTE FUNCTION accounting.reject_change();
