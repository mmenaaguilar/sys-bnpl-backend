---
name: add-dependency
description: Agrega, actualiza o quita un paquete npm en Cuotaflex con las precauciones contra paquetes maliciosos. Úsalo antes de ejecutar npm install con un paquete, al tocar package.json o package-lock.json, o al resolver un aviso de npm audit.
---

# Agregar o actualizar un paquete

1. **¿Hace falta?** Comprueba si Node.js, NestJS o unas pocas líneas propias lo resuelven.
2. **Revísalo** con `npm view <package>`: nombre exacto (hay copias con nombres parecidos), repositorio, mantenedores, fecha de publicación, dependencias y scripts de instalación.
3. **Pide aprobación** al usuario: qué paquete, para qué y qué alternativa hay.
4. **Instala** con `npm install <package>`, o con `--save-dev` si solo se usa al desarrollar.
5. **Comprueba** `npm audit`, `npm audit signatures` y el cambio en `package-lock.json`: no deben aparecer paquetes inesperados.
6. Ejecuta `npm run typecheck`, `npm test` y `npm run build`.

## Límites
- Solo npm. Nunca Yarn ni pnpm en este proyecto.
- No desactives `min-release-age` ni `ignore-scripts`, ni en `.npmrc` ni con opciones del comando.
- Si la única corrección de una vulnerabilidad tiene menos de 7 días, informa gravedad y si afecta a producción (`npm audit --omit=dev`), y deja que el usuario decida.
- No uses `npm audit fix --force`: puede cambiar versiones mayores.
- Si un paquete necesita su script de instalación, detente y consúltalo.
