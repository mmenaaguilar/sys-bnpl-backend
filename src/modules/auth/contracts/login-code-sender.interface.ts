export const LOGIN_CODE_SENDER = Symbol('LoginCodeSender');

export interface LoginCodeSender {
  /** Falla con `LoginCodeNotSentError` si no pudo enviarlo. */
  send(email: string, code: string): Promise<void>;
}
