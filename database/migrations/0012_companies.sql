ALTER TABLE merchants.merchants
  ADD COLUMN ruc text,
  ADD COLUMN legal_name text,
  ADD COLUMN address text,
  ADD COLUMN phone text,
  ADD CHECK (num_nulls(ruc, legal_name, address, phone) IN (0, 4)),
  DROP CONSTRAINT merchants_status_check,
  ADD CONSTRAINT merchants_status_check
    CHECK (status IN ('pending', 'active', 'suspended', 'closed'));

CREATE INDEX ON merchants.merchants (ruc);

UPDATE auth.accounts SET role = 'owner'
WHERE role = 'customer'
  AND id IN (SELECT owner_id FROM merchants.merchants);
