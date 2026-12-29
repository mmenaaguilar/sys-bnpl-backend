import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type {
  ReceivedWebhook,
  WebhookRepository,
} from '../../contracts/webhook-repository.interface.js';

@Injectable()
export class WebhookMemoryRepository implements WebhookRepository {
  private readonly webhooks = new Map<string, ReceivedWebhook>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async add(webhook: ReceivedWebhook): Promise<boolean> {
    const key = this.key(webhook.method, webhook.eventId);
    if (this.webhooks.has(key)) return false;
    this.unitOfWork.onRollback(() => this.webhooks.delete(key));
    this.webhooks.set(key, webhook);
    return true;
  }

  async has(method: string, eventId: string): Promise<boolean> {
    return this.webhooks.has(this.key(method, eventId));
  }

  async findByAttempt(attemptId: string): Promise<ReceivedWebhook[]> {
    return [...this.webhooks.values()].filter(
      (webhook) => webhook.attemptId === attemptId,
    );
  }

  private key(method: string, eventId: string): string {
    return `${method}:${eventId}`;
  }
}
