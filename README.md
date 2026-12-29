# sys-bnpl: backend

"Compra hoy y paga en cuotas, sin tarjeta de crédito." API en NestJS de un proyecto de portafolio. Todo el dinero es de prueba.

## Empezar

Requiere Node.js 24 o superior.

```bash
npm ci
cp .env.example .env
npm run start:dev
```

## Con Docker (opcional)

No necesita Node.js ni `.env`. Con Docker Desktop abierto:

```bash
docker compose up --build --watch
```

La API queda en `http://localhost:3000`, solo accesible desde tu computadora, y se recarga al guardar en `src`. Para ejecutar las pruebas dentro del contenedor:

```bash
docker compose run --build --rm backend npm test
```

La imagen de desarrollo incluye `procps` porque NestJS usa `ps` para cerrar el proceso anterior al recargar.

La imagen de producción se construye con `docker build --target production .`, pero no arranca hasta que exista el módulo `auth`.

## Dependencias

`.npmrc` espera 7 días antes de aceptar una versión nueva y bloquea los scripts de instalación. Usa `npm ci` para instalar lo que indica `package-lock.json`; `npm install` solo para agregar o actualizar un paquete.

## Comprobar

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

## Acceso provisional

Hasta que exista el módulo `auth`, el usuario se indica con las cabeceras `x-user-id` y `x-user-role` (`customer`, `merchant` o `admin`). La aplicación no arranca así fuera de `development` o `test`.

## Estado

Fase 2: base común, contabilidad (`accounting`) y evaluación crediticia (`risk`). Todavía no hay rutas de negocio.
