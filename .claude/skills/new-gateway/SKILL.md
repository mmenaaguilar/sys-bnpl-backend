---
name: new-gateway
description: Agrega una pasarela de pago a sys-bnpl como adaptador de PaymentGateway, con su firma de webhook y sus pruebas. Úsalo al integrar Mercado Pago, Stripe o PayPal, o al cambiar cómo se cobra, se consulta o se reembolsa con una pasarela.
---

# Agregar una pasarela

1. Lee la sección 6 de `../plan.md` y la documentación oficial vigente de la pasarela. No te guíes por la memoria.
2. Usa `fetch` de Node antes que un paquete. Si hace falta uno, sigue la guía `add-dependency`.
3. Crea `<name>.gateway.ts` en una carpeta propia dentro de `src/modules/payments/adapters`. Cumple `src/modules/payments/contracts/payment-gateway.interface.ts`.
4. Regístrala en `src/modules/payments/payments.module.ts`, solo si sus claves están en el entorno. Agrega los nombres de las claves, sin valores, a `.env.example`.
5. Agrégala a los casos de `src/modules/payments/adapters/payment-gateways.spec.ts`, con las respuestas HTTP simuladas.
6. Pruébala a mano con la cuenta de prueba y ejecuta `npm run typecheck` y `npm test`.

No cambies `domain`, `use-cases` ni otros módulos. Si parece necesario, detente y consúltalo.

## Reglas
- **Sin respuesta:** ante un corte, un tiempo agotado o un error 5xx devuelve `unknown`. Nunca `rejected`: pudo haber cobrado.
- **Tiempo máximo:** toda llamada tiene uno.
- **Sin duplicados:** envía `attemptId` y `refundId` como clave de idempotencia, y `attemptId` como referencia externa para poder buscar el cobro sin su código.
- **Cierre:** `closeCharge` devuelve cómo quedó de verdad. Si ya se pagó, `approved`; si aún no se puede cerrar, `pending`.
- **Monto:** devuelve el que informa la pasarela, no el que se pidió.
- **Moneda:** declara en `currency` la que cobra. La conversión ya la hace el dominio.
- **Webhook:** verifica la firma sobre `rawBody`, con comparación de tiempo constante. `eventId` debe ser igual cuando el aviso se repite.
- **Claves:** solo en `.env`. No las escribas en registros ni en mensajes de error.
