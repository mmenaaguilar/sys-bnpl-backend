import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import {
  type Authenticator,
  AUTHENTICATORS,
  type Authenticators,
} from '../../../../infrastructure/contracts/authenticator.interface.js';
import { SalesService } from '../../services/sales/sales.service.js';

/** Identifica al servidor de una tienda por su clave secreta. */
@Injectable()
export class MerchantKeyAuthenticator implements Authenticator, OnModuleInit {
  constructor(
    private readonly merchants: SalesService,
    @Inject(AUTHENTICATORS) private readonly authenticators: Authenticators,
  ) {}

  onModuleInit(): void {
    this.authenticators.register(this);
  }

  async authenticate(request: Request): Promise<AuthenticatedUser | undefined> {
    const key = request.header('x-merchant-key');
    const merchant = key ? await this.merchants.authenticate(key) : undefined;
    return merchant && { id: merchant.id, role: 'merchant' };
  }
}
