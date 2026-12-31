---
name: new-use-case
description: Crea o modifica una acción de negocio de sys-bnpl (carpeta en use-cases u operación de un servicio) con su prueba, transacción, eventos y permisos. Úsalo para acciones como RequestCredit, StartCharge o ProcessWebhook, y para decidir si una regla va en la entidad o en el caso de uso.
---

# Crear un caso de uso

## ¿Va aquí?
- La entidad puede hacerlo sola con sus datos: es un **método de la entidad**.
- Hay que buscar, guardar, llamar a una pasarela o coordinar varias entidades: es un **caso de uso**.
- Dos cambios que deben ocurrir siempre juntos en una entidad van en un solo método suyo.

## Pasos
1. Lee su descripción en la sección 5 de `../plan.md` y las pruebas clave de la sección 8.
2. Crea `use-cases/<action>/` con `<action>.ts`, `<action>.spec.ts` y, si tiene datos propios de entrada o salida, `<action>.model.ts`.
3. Escribe una clase `@Injectable()` con un método `execute`, que recibe contratos por `@Inject(SIMBOLO)`.
4. Regístrala en `<module>.module.ts`. Expórtala en `index.ts` solo si otro módulo la necesita.
5. Ejecuta `npm run typecheck` y `npm test`; si cambió un repositorio, también `npm run test:db`.

## Reglas
- **No llama a otro caso de uso de su módulo.** Lo común va en la entidad.
- **Otros módulos:** solo por su `index.ts` o por eventos.
- **Todo o nada:** agrupa los cambios con `UnitOfWork.run`.
- **Pasarelas:** nunca dentro de `run`. Guarda el intento, termina la unidad, llama y guarda el resultado en otra. Si no responde, el resultado es incierto, no rechazado.
- **Repeticiones:** un webhook, un evento o una tarea puede llegar dos veces. La segunda no cambia nada.
- **Permisos:** recibe `customerId` y comprueba que el recurso sea suyo. Si no lo es, responde igual que si no existiera.
- **Eventos:** publica con `EventBus` dentro de `run`, para que se descarten si algo falla. Si un oyente falla, el evento no se reintenta: no dejes dinero dependiendo solo de eso.
- **Listas:** si puede crecer, pide una página al repositorio y devuelve también el total. No traigas todo para cortarlo después.
- **Fecha:** de `Clock`.
- **HTTP:** el controlador valida la entrada, llama al caso de uso y nada más.

## Prueba
Usa los repositorios en memoria reales y un reloj fijo; simula solo las pasarelas y los módulos que aún no existen. Cubre el camino correcto, cada rechazo, la repetición y que un fallo a mitad no deje cambios.
