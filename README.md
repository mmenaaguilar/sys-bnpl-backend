# sys-bnpl: backend

Backend de una plataforma de financiamiento en el punto de venta bajo el modelo BNPL («compre ahora, pague después»). Los comercios electrónicos la integran como medio de pago a través de una página de pago alojada (*checkout page*), a la que se redirige al cliente para evaluar su cupo, formalizar el crédito y cobrar la primera de cuatro cuotas quincenales sin intereses.

La plataforma otorga el crédito directamente, sin depender de la línea de una tarjeta bancaria. Una vez confirmado el primer pago, notifica al comercio, le liquida el importe de la venta menos una comisión y asume tanto la cobranza de las cuotas restantes como el riesgo de impago.

## Funciones principales

- **Checkout:** entrega a la tienda el enlace de la página de pago y calcula las condiciones que se muestran en ella.
- **Evaluación crediticia:** determina el cupo de cada cliente y lo ajusta según su historial de pagos.
- **Créditos:** administra las cuotas, que vencen cada 15 días y no generan intereses, además de los recordatorios, la mora, las pérdidas y las devoluciones.
- **Pagos:** integra Mercado Pago, PayPal, Stripe y una pasarela simulada, con controles para no cobrar dos veces la misma cuota.
- **Tiendas:** autentica a cada comercio con una clave propia y le notifica el resultado de sus pedidos mediante avisos firmados (*webhooks*).
- **Contabilidad:** registra cada movimiento de dinero.

## Arquitectura

Es un **monolito modular** desarrollado con NestJS, TypeScript y PostgreSQL. Cada módulo sigue una **arquitectura hexagonal** (puertos y adaptadores): las reglas de negocio no dependen del framework, de la base de datos ni de las pasarelas, que se conectan como adaptadores reemplazables. Los módulos se comunican solo por su interfaz pública o por eventos, y pruebas automáticas verifican estos límites. El dominio aplica patrones tácticos de **DDD**, como entidades y objetos de valor.

Es un proyecto de portafolio: todo el dinero es de prueba y el pago a las tiendas se simula. La aplicación web, que incluye la página de pago, y dos tiendas de ejemplo se encuentran en [frontend-sys-bnpl](https://github.com/mmenaaguilar/frontend-sys-bnpl).

## Empezar

Requiere Node.js 24 o superior.

```bash
npm ci
node scripts/setup-env.mjs
npm run start:dev
```

## Con Docker (opcional)

Abre el backend y PostgreSQL, ya conectados. No necesita Node.js. Con Docker Desktop abierto, la primera vez crea tu `.env`, con claves nuevas para la base y para cifrar; si ya tienes uno, no lo toca:

```bash
docker compose run --build --rm setup
```

Desde entonces basta con:

```bash
docker compose up --build --watch
```

Espera a la base, aplica las migraciones que falten y arranca. La API queda en `http://localhost:3000`, solo accesible desde tu computadora, y se recarga al guardar en `src`. Usa la misma base que `npm run start:dev`, así que los datos se conservan al cambiar de uno a otro; no abras los dos a la vez.

- Las claves de las pasarelas, Google y Resend son opcionales. Para entrar a la gestión, pon tu correo en `ADMIN_EMAIL`.
- Guarda tu `.env`: sin su `ENCRYPTION_KEY` no se pueden leer los secretos guardados, y la clave de la base no cambia aunque la edites.
- Dentro de Docker, `localhost` es el propio contenedor. Por eso `compose.yaml` define `LOCAL_STORES_HOST`, con la que los avisos llegan a las tiendas de tu computadora. Solo vale al desarrollar.
- El front y las tiendas de prueba se abren desde su repositorio.

Para ejecutar las pruebas dentro del contenedor:

```bash
docker compose run --build --rm test
```

La imagen de desarrollo incluye `procps` porque NestJS usa `ps` para cerrar el proceso anterior al recargar.

La imagen de producción se construye con `docker build --target production .`. Necesita `DATABASE_URL`, y antes de arrancar se aplican las migraciones con `node dist/migrate.js`.

## Base de datos

Sin `DATABASE_URL` los datos se guardan en memoria y se borran al reiniciar; solo se permite en `development` y `test`. Para guardarlos en PostgreSQL, con Docker Desktop abierto:

1. Ejecuta `node scripts/setup-env.mjs` si aún no tienes `.env`. Si ya lo tienes, pon en él una clave sin símbolos en `POSTGRES_PASSWORD` y la misma en `DATABASE_URL=postgresql://sys_bnpl:<clave>@localhost:5434/sys_bnpl`. En `ENCRYPTION_KEY`, 64 caracteres hexadecimales al azar.
2. Inicia PostgreSQL: `docker compose up --detach --wait postgres`.
3. Aplica las migraciones: `npm run db:migrate`. Repítelo cuando haya una nueva; sin ella la aplicación no arranca.

La clave se fija la primera vez que se inicia. Las tiendas de prueba y los cobros de la pasarela simulada siguen en memoria.

La carpeta `database/` contiene:

- `migrations/`: los cambios, en orden.
- `schema/`: cómo está la base hoy, un archivo por módulo. Se genera; no se edita a mano.

Para cambiar la base:

1. Crea el siguiente archivo en `migrations/`, como `0009_add_phone.sql`. Nunca edites uno que ya se aplicó.
2. Con Docker Desktop abierto, ejecuta `npm run db:schema` para actualizar `schema/`.
3. Ejecuta `npm run test:db` y luego `npm run db:migrate`.

Reglas:

- Cada módulo tiene su propio esquema y no enlaza tablas de otro: guarda solo el identificador.
- El dinero se guarda en céntimos enteros (`bigint`) con su moneda. Las fechas, con zona horaria (`timestamptz`).
- Lo que no puede repetirse lo impide también la base, con `UNIQUE`.

## Dependencias

`.npmrc` espera 7 días antes de aceptar una versión nueva y bloquea los scripts de instalación. Usa `npm ci` para instalar lo que indica `package-lock.json`; `npm install` solo para agregar o actualizar un paquete.

## Comprobar

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:db
```

`npm run test:db` repite las pruebas sobre PostgreSQL en una base desechable, y necesita Docker Desktop abierto.

## Acceso

- **Clientes y administradores:** entran con un código de un solo uso que llega a su correo o, si la crearon, con su contraseña. También con Google, si está activo. Quien la olvida entra con un código y crea otra. La sesión va en una cookie `HttpOnly` y se puede anular al instante.
- **Roles:** cada cuenta tiene uno: `customer`, `collaborator`, `owner` o `admin`. Cada uno incluye los permisos de los anteriores.
- **Administrador:** solo el correo de `ADMIN_EMAIL`, aunque la cuenta ya exista. Se revisa al arrancar; si lo cambias, el anterior deja de administrar y ambos deben volver a entrar.
- **Tiendas:** su servidor envía su clave en `x-merchant-key`.
- **Clientes de prueba:** `ana@example.com`, `luis@example.com` y `rosa@example.com`, solo con `NODE_ENV=development`.

La aplicación no arranca fuera de `development` o `test` sin `RESEND_API_KEY`.

### Google
Se activa con `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env`, de un cliente OAuth de tipo "Aplicación web". Su URI de redirección autorizado es `<FRONT_URL>/api/auth/google/callback`; en desarrollo, `http://localhost:4200/api/auth/google/callback`. Lleva a la misma cuenta que los otros métodos si el correo coincide.

### Correos
Con `RESEND_API_KEY` en `.env`, los códigos se envían con [Resend](https://resend.com). `EMAIL_FROM` es el remitente; vacío usa el de prueba de Resend, que **solo entrega al correo con el que se creó esa cuenta**. Para enviar a cualquiera hay que verificar un dominio propio.

En desarrollo, si falta la clave o Resend no acepta el envío, el código aparece en la consola del backend.

## Rutas

- `GET /auth/methods`: formas de entrar activas.
- `GET /auth/google`: lleva a Google y, al volver, a la página de entrada del front.
- `POST /auth/code`: envía un código al correo. Cuerpo: `{ "email": "..." }`.
- `POST /auth/session`: entra con el código o la contraseña y abre la sesión. Cuerpo: `{ "email": "...", "code": "..." }` o `{ "email": "...", "password": "..." }`.
- `POST /auth/password`: crea o cambia la contraseña, hasta 15 minutos después de entrar. Cierra las demás sesiones. Cuerpo: `{ "password": "..." }`.
- `GET /auth/me`: quién tiene la sesión abierta. Con el rol `newcomer` aún faltan sus datos.
- `POST /auth/profile`: completa nombre y DNI, una sola vez. Cuerpo: `{ "name": "...", "dni": "..." }`.
- `POST /auth/sign-out`: cierra la sesión.
- `POST /orders`: la tienda registra un pedido con su clave en `x-merchant-key` y recibe el enlace para el cliente. Cuerpo: `merchantOrderId`, `amountCents`, `description`, `successUrl` y `cancelUrl`.
- `GET /orders/:id`: datos del pedido para el cliente.
- `GET /orders/:id/quote`: cuotas, fechas, mora y evaluación, antes de aceptar.
- `POST /orders/:id/return`: la tienda devuelve la compra completa, con su clave en `x-merchant-key`.
- `POST /credits`: crea la compra en cuotas. Cuerpo: `{ "orderId": "...", "acceptsTerms": true }`.
- `GET /credits?page=1&size=4`: compras del cliente por página, primero la más reciente, y cuántas hay en total (`total`). `size` llega hasta 50. Con `orderId` da la de un pedido, y con `ids`, separados por comas, solo esas.
- `GET /credits/:id`: una compra con sus cuotas y el pago de la siguiente, si ya se intentó.
- `GET /credit-profile`: puntos, cupo, compras a la vez e historial, solo los del propio cliente.
- `POST /credits/:id/installments/:number/payment`: inicia el pago de una cuota y devuelve el enlace. Cuerpo: `{ "method": "simulated" }`.
- `GET /credits/portfolio`: deuda, mora, pérdidas y ganancia. Solo con el rol `admin`.
- `GET /settlements`: lo pagado a la tienda, con su clave en `x-merchant-key`.
- `GET /payments/methods`: códigos de los medios de pago disponibles.
- `GET /payments/:reference`: historial de un pago, solo para su cliente.
- `POST /payments/:reference/verify`: consulta a la pasarela un pago en espera, cuando el cliente vuelve.
- `POST /payments/:reference/method`: cierra el intento abierto y abre otro. Cuerpo: `{ "method": "simulated" }`.
- `POST /webhooks/:method`: avisos firmados de las pasarelas.
- `GET /simulated-gateway/charges/:code`: estado de un cobro simulado.
- `POST /simulated-gateway/charges/:code`: paga o rechaza un cobro simulado. Cuerpo: `{ "result": "approved", "webhooks": 1 }`; `webhooks` va de 0 (aviso perdido) a 5 (repetido).

Un error de negocio responde 422 con su mensaje.

## Mercado Pago
Usa Checkout Pro con la Orders API. El medio `mercado-pago` se activa al completar en `.env`:
- `MERCADO_PAGO_ACCESS_TOKEN`: el Access Token de **prueba** de la aplicación.
- `MERCADO_PAGO_PAYER_EMAIL`: correo del comprador de prueba. Es provisional, hasta que el cliente tenga su cuenta.
- `MERCADO_PAGO_WEBHOOK_SECRET`: firma secreta de los avisos, del evento "Order (Mercado Pago)" hacia `https://<api>/webhooks/mercado-pago`. Sin ella los avisos se rechazan, y el pago se confirma cuando el cliente vuelve o al vencer el enlace.

## PayPal
Usa la Orders API, siempre en Sandbox, y cobra en dólares con el tipo de cambio de `business-rules.ts`. El medio `paypal` se activa al completar en `.env`:
- `PAYPAL_CLIENT_ID` y `PAYPAL_CLIENT_SECRET`: claves **Sandbox** de la aplicación.
- `PAYPAL_WEBHOOK_ID`: identificador del aviso hacia `https://<api>/webhooks/paypal`, con los eventos `CHECKOUT.ORDER.APPROVED` y `PAYMENT.CAPTURE.COMPLETED`. Sin él los avisos se rechazan.

## Stripe
Usa Stripe Checkout, siempre en modo de prueba, y cobra en soles con tarjeta. El medio `stripe` se activa al completar en `.env`:
- `STRIPE_SECRET_KEY`: clave de prueba. Sin una cuenta, se obtiene con `stripe sandbox create --email <correo>` y vence en 7 días. Una clave real impide arrancar.
- `STRIPE_WEBHOOK_SECRET`: firma de los avisos. Sin ella se rechazan. En desarrollo la entrega este comando, que reenvía los avisos a tu equipo:

```bash
stripe listen --events checkout.session.completed,checkout.session.expired --forward-to localhost:3000/webhooks/stripe
```

## Tiendas

Una persona con cuenta registra hasta 5 tiendas. Cada una espera la aprobación del administrador antes de vender.

- `GET` y `POST /business/merchants`: ver las propias y registrar una. Cuerpo: `{ "name": "...", "returnOrigins": ["https://tienda.pe"], "webhookUrl": "https://tienda.pe/avisos", "company": { "ruc": "...", "legalName": "...", "address": "...", "phone": "..." } }`. `returnOrigins` y `webhookUrl` son opcionales al registrar: sin ellos la tienda no crea pedidos hasta que se completan. Con la primera, un cliente pasa a ser `owner`. La respuesta incluye `key` y `webhookSecret`, que no se vuelven a mostrar.
- `PUT /business/merchants/:id`: cambiar nombre y direcciones.
- `PUT /business/merchants/:id/company`: cambiar los datos de la empresa. Aprobada, conserva el RUC y la razón social.
- `POST /business/merchants/:id/close`: desvincularla para siempre. Sus ventas se conservan.
- `POST /business/merchants/:id/key` y `.../webhook-secret`: crear otra clave; la anterior deja de servir.
- `GET /business/merchants/:id/activity`: totales de dinero y comisión.
- `GET /business/merchants/:id/orders?page=1&size=5&day=2026-12-30`: los pedidos por página, con el estado de su aviso, y cuántos hay en total (`total`). `size` llega hasta 50; `day` es opcional y usa la hora de Perú.
- `POST /business/merchants/:id/notices/:noticeId/resend`: volver a enviar un aviso que no llegó.
- `POST /business/merchants/:id/test-notice`: enviar un aviso de tipo `test` y ver cómo respondió la tienda.
- `GET /business/merchants/:id/team`, `POST .../invitations` con `{ "email": "..." }`, `DELETE .../invitations/:invitationId` y `DELETE .../collaborators/:accountId`: colaboradores de la tienda, solo para el dueño. Un colaborador puede salir solo.
- `GET /business/invitations/:id` y `POST .../accept`: ver y aceptar una invitación. Solo sirve con el correo invitado, durante 7 días.
- `GET /admin/merchants`, `POST /admin/merchants/:id/activate` y `.../suspend`: solo el administrador.

Un colaborador ve ventas y avisos, los reenvía o prueba, y cambia nombre y direcciones. No cambia las claves, los datos de la empresa ni los colaboradores, y no puede desvincular la tienda.

De la clave solo se guarda su hash. La clave de firma se guarda cifrada con `ENCRYPTION_KEY` (32 bytes en hexadecimal), obligatoria con PostgreSQL. Si la pierdes, cada tienda debe crear otra clave de firma. Fuera de desarrollo solo se aceptan direcciones públicas con `https`.

## Tienda de prueba

Se activa si `DEMO_MERCHANT_KEY` y `DEMO_MERCHANT_WEBHOOK_SECRET` tienen un valor en `.env`. Genera cada una con:

```bash
node -e "console.log(crypto.randomBytes(32).toString('hex'))"
```

Los avisos van a `DEMO_MERCHANT_URL/webhooks/sys-bnpl` con la cabecera `x-sys-bnpl-signature: t=<segundos>,v1=<firma>`. La firma es el HMAC-SHA256 de `<segundos>.<cuerpo>` con el secreto de avisos. La tienda debe comprobarla e ignorar los avisos antiguos y los que tengan un `id` repetido.
