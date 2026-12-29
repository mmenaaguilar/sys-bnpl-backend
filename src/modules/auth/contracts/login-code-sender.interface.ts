export const LOGIN_CODE_SENDER = Symbol('LoginCodeSender');

export interface LoginCodeSender {
  send(email: string, code: string): Promise<void>;
}
