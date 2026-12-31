import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { Public } from '../../../../infrastructure/auth/access.decorators.js';
import { ProcessWebhook } from '../../use-cases/process-webhook/process-webhook.js';
import { SimulatedGateway } from './simulated.gateway.js';

const MAX_WEBHOOKS = 5;

/** Datos y resultado de cada cobro, para la página de pago del front. Solo para desarrollo. */
@Public()
@Controller('simulated-gateway/charges')
export class SimulatedController {
  constructor(
    private readonly gateway: SimulatedGateway,
    private readonly processWebhook: ProcessWebhook,
  ) {}

  @Get(':code')
  show(@Param('code') code: string) {
    const charge = this.gateway.getCharge(code);
    if (!charge) throw new NotFoundException('El cobro no existe.');
    const { amount, state, returnUrl } = charge;
    return { amount, status: state.status, returnUrl };
  }

  /** `webhooks` indica cuántas veces se avisa: 0 simula un aviso perdido. */
  @Post(':code')
  @HttpCode(200)
  async decide(
    @Param('code') code: string,
    @Body() body?: { result?: unknown; webhooks?: unknown },
  ) {
    const webhooks = body?.webhooks ?? 1;
    if (
      (body?.result !== 'approved' && body?.result !== 'rejected') ||
      typeof webhooks !== 'number' ||
      !Number.isInteger(webhooks) ||
      webhooks < 0 ||
      webhooks > MAX_WEBHOOKS
    ) {
      throw new BadRequestException(
        `Indica result (approved o rejected) y webhooks (de 0 a ${MAX_WEBHOOKS}).`,
      );
    }
    if (this.show(code).status !== 'pending') {
      throw new BadRequestException('El cobro ya no está pendiente.');
    }

    if (body.result === 'approved') this.gateway.pay(code);
    else this.gateway.reject(code);

    const webhook = this.gateway.createWebhook(code);
    const results: string[] = [];
    for (let sent = 0; sent < webhooks; sent++) {
      results.push(
        await this.processWebhook.execute(this.gateway.method, webhook),
      );
    }
    return { ...this.show(code), webhooks: results };
  }
}
