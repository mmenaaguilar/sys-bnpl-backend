---
name: close-phase
description: Cierra una fase o rama de Cuotaflex con las comprobaciones, la revisión contra el plan, el commit y la petición de aprobación. Úsalo al terminar una fase, antes de integrar en main o cuando el usuario pregunte si una fase está lista.
---

# Cerrar una fase

1. **Compara con el plan.** Repasa en `../plan.md` la fase, sus entidades, sus casos de uso y sus pruebas clave. Anota lo que falta o cambió.
2. **Ejecuta todo**, en paralelo si puedes:
   - `npm run typecheck`
   - `npm run lint`
   - `npm run format:check`
   - `npm test`
   - `npm run build`
3. **Arranca la aplicación** y prueba las rutas nuevas, también sin usuario y con el recurso de otro cliente.
4. **Revisa los cambios** con `git status` y `git diff main`: sin claves, archivos temporales ni cambios en el interior de otro módulo.
5. **Actualiza** el estado en `README.md` y, si algo cambió con acuerdo del usuario, `../plan.md`.
6. **Registra** el trabajo en la rama de la fase.
7. **Informa** en español sencillo: qué quedó hecho, resultado real de las pruebas, diferencias con el plan y pendientes.
8. **Pide aprobación y detente.** No integres ni empieces la fase siguiente sin ella.

## Con la aprobación
1. `git switch main` y `git merge --no-ff <branch>`.
2. Crea la rama siguiente desde `main`, con el nombre que indica el plan.

No subas nada a GitHub hasta que el usuario lo indique. Si una prueba falla, corrige la causa; no la borres ni la debilites.
