import { Logger } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import type { LoginCodeSender } from '../../contracts/login-code-sender.interface.js';
import { LoginCodeNotSentError } from '../../domain/login-code/login-code.errors.js';

const API_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;
const { validMinutes } = businessRules.access.loginCode;

export interface ResendOptions {
  readonly apiKey: string;
  /** Remitente, como `sys-bnpl <acceso@dominio.pe>`. */
  readonly from: string;
  /** Recibe el código si el correo no sale. Solo para desarrollo. */
  readonly fallback?: LoginCodeSender;
  readonly fetch?: typeof fetch;
}

/** Envía el código por correo con Resend. */
export class ResendLoginCodeSender implements LoginCodeSender {
  private readonly logger = new Logger(ResendLoginCodeSender.name);

  constructor(private readonly options: ResendOptions) {}

  async send(email: string, code: string): Promise<void> {
    if (await this.deliver(email, code)) return;
    if (!this.options.fallback) throw new LoginCodeNotSentError();
    await this.options.fallback.send(email, code);
  }

  private async deliver(email: string, code: string): Promise<boolean> {
    const { apiKey, from } = this.options;
    try {
      const response = await (this.options.fetch ?? fetch)(API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: `${code} es tu código de sys-bnpl`,
          text: `Tu código para entrar a sys-bnpl es ${code}.\n\nVence en ${validMinutes} minutos y sirve una sola vez. No lo compartas con nadie.\n\nSi no lo pediste, ignora este correo.`,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) this.logger.warn(`Resend respondió ${response.status}`);
      return response.ok;
    } catch {
      this.logger.warn('Resend no respondió');
      return false;
    }
  }
}
