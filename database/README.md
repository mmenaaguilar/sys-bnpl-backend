# Base de datos

- `migrations/`: los cambios, en orden. Se aplican con `npm run db:migrate`.
- `schema/`: cómo está la base hoy, un archivo por módulo. Se genera con `npm run db:schema`; no se edita a mano.

## Cambiar la base
1. Crea el siguiente archivo en `migrations/`, como `0008_agregar_telefono.sql`. Nunca edites uno que ya se aplicó.
2. Con Docker abierto, ejecuta `npm run db:schema` para actualizar `schema/`.
3. Ejecuta `npm run test:db` y luego `npm run db:migrate`.

## Reglas
- Cada módulo tiene su propio esquema y no enlaza tablas de otro: guarda solo el identificador.
- El dinero se guarda en céntimos enteros (`bigint`) con su moneda. Las fechas, con zona horaria (`timestamptz`).
- Lo que no puede repetirse lo impide también la base, con `UNIQUE`.
