import {
  Controller,
  HttpCode,
  Param,
  Post,
  type RawBodyRequest,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../../../infrastructure/auth/access.decorators.js';
import { ProcessWebhook } from '../../use-cases/process-webhook/process-webhook.js';

/** Recibe los avisos de las pasarelas, que se autentican con su firma. */
@Public()
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly processWebhook: ProcessWebhook) {}

  @Post(':method')
  @HttpCode(200)
  async receive(
    @Param('method') method: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const result = await this.processWebhook.execute(method, {
      headers: request.headers,
      rawBody: request.rawBody ?? Buffer.alloc(0),
    });
    if (result === 'invalid-signature') {
      throw new UnauthorizedException('Firma inválida.');
    }
    if (result === 'retry-later') {
      throw new ServiceUnavailableException('Envía el aviso más tarde.');
    }
    return { result };
  }
}
