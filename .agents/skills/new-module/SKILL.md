---
name: new-module
description: Crea un módulo de negocio de sys-bnpl en src/modules con sus carpetas, su puerta pública y sus límites. Úsalo al empezar accounting, risk, payments, merchants, credits o auth, o al agregar una entidad, un contrato o un repositorio a un módulo.
---

# Crear un módulo

1. Lee en `../plan.md` la estructura (sección 3), las entidades (4) y los casos de uso (5) del módulo. Si el plan no cubre algo, pregunta antes de inventarlo.
2. Elige la forma que indica el plan:
   - `payments` y `credits`: `domain`, `use-cases`, `contracts` y `adapters`.
   - `risk` y `accounting`: `domain`, `contracts`, `adapters` y un `<module>.service.ts` que ofrece las operaciones. `merchants` hace varios trabajos: cada uno tiene su carpeta en `services`.
   - `auth`: `contracts`, `adapters` y `auth.service.ts`; agrega `domain` si aparece una regla.
3. Construye de adentro hacia afuera: entidad con su prueba, contratos, casos de uso o servicio, adaptadores y, al final, `<module>.module.ts` e `index.ts`.
4. Impórtalo en `src/app.module.ts` desde `./modules/<module>/index.js`.
5. Ejecuta `npm run typecheck` y `npm test`.

Crea solo carpetas y archivos con contenido.

## Entidad
- Constructor privado y métodos con nombre de negocio, como `payInstallment`. Nunca `setStatus()`.
- Protege sus reglas y lanza errores que extienden `DomainError` (`src/kernel/domain-error.ts`), con mensaje en español.
- Recibe la fecha, los identificadores y las reglas como parámetros. No usa `new Date()`, NestJS ni `src/config/business-rules.ts`.
- La prueba cubre cada regla del plan, también lo que debe rechazarse.

## Contrato
Interfaz y símbolo juntos en `<name>.interface.ts`, como en `src/infrastructure/contracts/clock.interface.ts`. Se inyecta con `@Inject(SIMBOLO)` y la interfaz se importa con `type`.

## Repositorio en memoria
- Guarda y devuelve copias: modificar una entidad sin guardarla no debe cambiar lo almacenado.
- Antes de cada escritura registra cómo deshacerla con `onRollback` de `MemoryUnitOfWork` (`src/infrastructure/adapters/memory.unit-of-work.ts`).

## Puerta pública
`index.ts` exporta solo lo que otros necesitan: el módulo de NestJS, las operaciones ofrecidas, sus tipos y los eventos. Nunca entidades, repositorios ni adaptadores. Para que otro módulo inyecte una operación, agrégala también a `exports` del módulo.
