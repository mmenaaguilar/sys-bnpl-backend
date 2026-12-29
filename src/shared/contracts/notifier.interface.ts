export const NOTIFIER = Symbol('Notifier');

export interface Notification {
  readonly recipientId: string;
  readonly subject: string;
  readonly message: string;
}

/** Avisos a personas. Los avisos entre servidores no pasan por aquí. */
export interface Notifier {
  notify(notification: Notification): Promise<void>;
}
