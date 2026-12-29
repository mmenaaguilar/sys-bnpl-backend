# Cuotaflex: backend

"Compra hoy y paga en cuotas, sin tarjeta de crédito." API en NestJS de un proyecto de portafolio. Todo el dinero es de prueba.

## Empezar

Requiere Node.js 24 o superior.

```bash
npm install
cp .env.example .env
npm run start:dev
```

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

Fase 0 (`base/project`): base común y prueba de arquitectura. Todavía no hay rutas de negocio.
