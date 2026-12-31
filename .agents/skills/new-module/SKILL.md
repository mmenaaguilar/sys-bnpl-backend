---
name: new-module
description: Crea un módulo de negocio de sys-bnpl en src/modules con sus carpetas, sus repositorios en memoria y PostgreSQL, su migración, su puerta pública y sus límites. Úsalo al empezar accounting, risk, payments, merchants, credits o auth, o al agregar una entidad, un contrato o un repositorio a un módulo.
---

# Crear un módulo

1. Lee en `../plan.md` la estructura (sección 3), las entidades (4) y los casos de uso (5) del módulo. Si el plan no cubre algo, pregunta antes de inventarlo.
2. Elige la forma que indica el plan:
   - `payments` y `credits`: `domain`, `use-cases`, `contracts` y `adapters`.
   - `risk` y `accounting`: `domain`, `contracts`, `adapters` y un `<module>.service.ts` que ofrece las operaciones. `merchants` hace varios trabajos: cada uno tiene su carpeta en `services`.
   - `auth`: `contracts`, `adapters` y `auth.service.ts`; agrega `domain` si aparece una regla.
3. Construye de adentro hacia afuera: entidad con su prueba, contratos, casos de uso o servicio, adaptadores y, al final, `<module>.module.ts` e `index.ts`.
4. Impórtalo en `src/app.module.ts` desde `./modules/<module>/index.js`.
5. Ejecuta `npm run typecheck`, `npm test` y `npm run test:db`.

Crea solo carpetas y archivos con contenido.

## Entidad
- Constructor privado y métodos con nombre de negocio, como `payInstallment`. Nunca `setStatus()`.
- Protege sus reglas y lanza errores que extienden `DomainError` (`src/kernel/domain-error.ts`), con mensaje en español.
- Recibe la fecha, los identificadores y las reglas como parámetros. No usa `new Date()`, NestJS ni `src/config/business-rules.ts`.
- La prueba cubre cada regla del plan, también lo que debe rechazarse.

## Contrato
Interfaz y símbolo juntos en `<name>.interface.ts`, como en `src/infrastructure/contracts/clock.interface.ts`. Se inyecta con `@Inject(SIMBOLO)` y la interfaz se importa con `type`.

## Piezas comunes
Úsalas antes de escribir otra:

| Necesitas | Pieza |
|---|---|
| Dinero | `Money`, en `src/kernel/money/money.ts` |
| Rechazar algo por una regla | `DomainError`, en `src/kernel/domain-error.ts` |
| Recorrer muchos registros por partes, en una tarea | `src/kernel/batches.ts` |
| Leer `page` y `size` de una ruta | `parsePage`, en `src/infrastructure/http/page-query.ts` |
| Elegir entre memoria y PostgreSQL | `persisted`, en `src/infrastructure/adapters/persistence.ts` |
| Convertir filas de PostgreSQL | `src/infrastructure/adapters/postgres/rows.ts` |
| Repetir una tarea cada cierto tiempo | `src/infrastructure/jobs/recurring-job.ts` |

## Repositorios
Cada contrato tiene dos, en `adapters/memory` y `adapters/postgres`, que deben comportarse igual. Se registran juntos con `persisted`. `npm test` prueba el de memoria y `npm run test:db`, el de PostgreSQL.

**Listas:** si puede crecer, el repositorio recibe `offset` y `limit` y devuelve solo esa parte y el `total`. En PostgreSQL se filtra, ordena y corta en la consulta, con un índice que la cubra. Ejemplo: `findPage` en `src/modules/credits/adapters/postgres/credit-postgres.repository.ts`.

### En memoria
- Guarda y devuelve copias: modificar una entidad sin guardarla no debe cambiar lo almacenado.
- Antes de cada escritura registra cómo deshacerla con `onRollback` de `MemoryUnitOfWork` (`src/infrastructure/adapters/memory.unit-of-work.ts`).

### En PostgreSQL
- Usa `PostgresDatabase`, con los valores como `$1`, nunca dentro del texto de la consulta.
- Una tabla o columna nueva necesita una migración en `database/migrations`. Nunca edites una ya aplicada.
- Cada módulo tiene su esquema y no enlaza tablas de otro. El dinero va en céntimos (`bigint`) y las fechas, en `timestamptz`.
- Tras una migración: `npm run db:schema`, `npm run test:db` y `npm run db:migrate`, que cambia la base real: avisa antes.

## Puerta pública
`index.ts` exporta solo lo que otros necesitan: el módulo de NestJS, las operaciones ofrecidas, sus tipos y los eventos. Nunca entidades, repositorios ni adaptadores. Para que otro módulo inyecte una operación, agrégala también a `exports` del módulo.
