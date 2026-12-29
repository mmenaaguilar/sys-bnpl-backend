import { Injectable, Logger } from '@nestjs/common';
import type { LoginCodeSender } from '../../contracts/login-code-sender.interface.js';

const SAFE_ENVIRONMENTS = ['development', 'test'];

/**
 * Muestra el código en la consola en lugar de enviarlo. Impide arrancar si
 * NODE_ENV no es seguro, porque quien lea los registros podría entrar.
 */
@Injectable()
export class ConsoleLoginCodeSender implements LoginCodeSender {
  private readonly logger = new Logger(ConsoleLoginCodeSender.name);

  constructor() {
    if (!SAFE_ENVIRONMENTS.includes(process.env.NODE_ENV ?? '')) {
      throw new Error(
        'El envío de códigos por consola solo funciona con NODE_ENV=development o test. Copia .env.example como .env para desarrollar.',
      );
    }
  }

  async send(email: string, code: string): Promise<void> {
    this.logger.log(`Código para ${email}: ${code}`);
  }
}
