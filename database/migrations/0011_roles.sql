CREATE TABLE auth.roles (
  name text PRIMARY KEY,
  description text NOT NULL
);

INSERT INTO auth.roles (name, description) VALUES
  ('customer', 'Compra y paga sus cuotas.'),
  ('collaborator', 'Además, maneja las tiendas a las que lo invitaron.'),
  ('owner', 'Además, registra sus tiendas y tiene el control total de ellas.'),
  ('admin', 'Además, aprueba y suspende tiendas y ve el resumen del negocio.');

ALTER TABLE auth.accounts
  DROP CONSTRAINT accounts_role_check,
  ADD FOREIGN KEY (role) REFERENCES auth.roles (name);
