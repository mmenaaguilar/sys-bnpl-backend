import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { AuthService } from '../../auth.service.js';

/** Al arrancar, deja como administrador solo al correo configurado. */
@Injectable()
export class AdminRoleStartup implements OnApplicationBootstrap {
  constructor(private readonly auth: AuthService) {}

  onApplicationBootstrap(): Promise<void> {
    return this.auth.syncAdmin();
  }
}
