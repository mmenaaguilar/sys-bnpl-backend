---
name: close-phase
description: Cierra una fase o rama de sys-bnpl con las comprobaciones, la revisión contra el plan, el commit y la petición de aprobación. Úsalo al terminar una fase, antes de integrar en main o cuando el usuario pregunte si una fase está lista.
---

# Cerrar una fase

1. **Compara con el plan.** Repasa en `../plan.md` la fase, sus entidades, sus casos de uso y sus pruebas clave. Anota lo que falta o cambió.
2. **Ejecuta todo**, en paralelo si puedes:
   - `npm run typecheck`
   - `npm run lint`
   - `npm run format:check`
   - `npm test`
   - `npm run build`
   - `npm run test:db`, con Docker Desktop abierto
3. **Arranca la aplicación** y prueba las rutas nuevas, también sin usuario y con el recurso de otro cliente. Si cambió algo de Docker, la configuración o el arranque, repítelo con `docker compose up --build --watch`.
4. **Revisa los cambios** con `git status` y `git diff main`: sin claves, archivos temporales ni cambios en el interior de otro módulo.
5. **Actualiza** `README.md` si cambió cómo se usa el proyecto y, si algo cambió con acuerdo del usuario, `../plan.md`.
6. **Registra** el trabajo en la rama actual.
7. **Informa** en español sencillo: qué quedó hecho, resultado real de las pruebas, diferencias con el plan y pendientes.
8. **Pide aprobación y detente.** No integres ni empieces la fase siguiente sin ella.

## Con la aprobación
Si trabajaste en otra rama, `git switch main` y `git merge --no-ff <branch>`. Crea ramas solo si el usuario lo pide.

No subas nada a GitHub sin preguntar antes. Si una prueba falla, corrige la causa; no la borres ni la debilites.
