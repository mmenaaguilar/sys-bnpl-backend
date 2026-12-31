# sys-bnpl: backend

Compra en cuotas con cuatro medios de pago. Proyecto de portafolio: el dinero es siempre de prueba.
El plan completo está en `../plan.md`; léelo antes de empezar una fase.

## Idioma
- Carpetas, archivos y código en inglés. Documentación, comentarios, nombres de pruebas y mensajes al usuario en español.

## Arquitectura
Monolito modular. Cada módulo de `src/modules` se usa solo por su `index.ts` o por eventos.
- `domain`: reglas puras; solo usa `domain` y `kernel`. Sin NestJS ni otros paquetes.
- `contracts`: interfaces (`.interface.ts`), cada una con su `Symbol` para inyectarla.
- `use-cases`: una carpeta por acción. Un caso de uso no llama a otro de su módulo.
- `adapters`: detalles como HTTP, memoria, pasarelas y tareas.
- `<module>.service.ts`: en los módulos sin `use-cases`, ofrece las operaciones y respeta los mismos límites. Si el módulo hace varios trabajos, van en `services`, una carpeta por trabajo, como `merchants/services/sales`. Un servicio tiene `.model.ts` solo si entrega datos que no están en `domain`.

Fuera de los módulos, y sin depender de ninguno:
- `src/kernel`: piezas puras para escribir las reglas (`Money`, `DomainError`, `DomainEvent`). No usa paquetes ni otras carpetas.
- `src/infrastructure`: servicios técnicos comunes (hora, transacciones, eventos, avisos, acceso y errores HTTP). Los casos de uso solo usan sus `contracts`. Lo técnico de un solo módulo, como una pasarela, va en los `adapters` de ese módulo.

`test/architecture.spec.ts` comprueba estos límites. Si falla, corrige el código, no la prueba.

## Reglas
- Sin comentarios de desarrollador: nada de `//`, `/* */`, código comentado ni notas o pendientes, tampoco `#` en la configuración. Solo se permite documentación `/** */` breve que describa una función, un método, una clase, un tipo o una variable. `test/comments.spec.ts` lo comprueba en el código.
- El dinero va siempre en `Money` (céntimos enteros). Nunca uses decimales.
- Las entidades cambian con métodos de negocio, nunca con `setStatus()`. Una entidad interna solo se modifica a través de su principal.
- No llames a una pasarela dentro de `UnitOfWork.run`: guarda el intento antes y llama después.
- La hora se obtiene de `Clock`, no de `new Date()`.
- Los valores del negocio están en `src/config/business-rules.ts`. El dominio los recibe como parámetro.
- Una lista que puede crecer se entrega por páginas, con su total.
- Los cambios en `domain` o en los casos de uso se avisan al usuario antes de hacerlos.
- Toda ruta es privada salvo `@Public()`. El caso de uso comprueba que el recurso sea del cliente.
- Las claves van en `.env`, nunca en el código ni en el chat.

## Técnica
- ESM: los imports relativos terminan en `.js`. Las interfaces se importan con `type`.
- Pruebas con Vitest (`vi.fn()`), junto al código como `*.spec.ts`.
- Antes de cerrar una fase: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build` y `npm run test:db`.

## Levantar el proyecto
- Sin Docker para el backend: `npm run start:dev`, con PostgreSQL encendido.
- Con Docker: `docker compose up --build --watch` abre el backend y PostgreSQL, ya conectados, y aplica las migraciones. En un equipo nuevo, antes, `docker compose run --build --rm setup` crea el `.env`.
- Las dos formas usan la misma base y el mismo puerto: no las abras a la vez. Los pasos completos están en `README.md`.
- `npm test` nunca usa la base real, y `npm run test:db` usa una desechable.

## Dependencias
- Solo npm; no mezclar con Yarn. Instala con `npm ci`.
- Cada paquete nuevo debe justificarse y acordarse con el usuario. Antes de agregarlo, mira si Node o NestJS ya lo resuelven.
- No quites `min-release-age` ni `ignore-scripts` de `.npmrc`. Una excepción por un parche urgente se consulta antes.
- Tras cambiar dependencias: `npm audit` y `npm audit signatures`.

## Fases
Trabaja en la rama actual; crea otra solo si el usuario lo pide. Solo se integra en `main` con las pruebas pasando y con la aprobación del usuario. No envíes nada a GitHub sin preguntar antes.

## Guías por tarea (skills)
Lee la guía completa antes de empezar la tarea:
- `.agents/skills/new-module/SKILL.md`: crear un módulo.
- `.agents/skills/new-use-case/SKILL.md`: crear una acción de negocio.
- `.agents/skills/new-gateway/SKILL.md`: agregar una pasarela de pago.
- `.agents/skills/add-dependency/SKILL.md`: agregar o actualizar un paquete.
- `.agents/skills/close-phase/SKILL.md`: terminar una fase.

El original está en `.claude/skills`; `.agents/skills` es una copia. Edita solo el original y ejecuta `npm run skills:sync`.
