import { Injectable, Logger } from '@nestjs/common';
import type {
  Notification,
  Notifier,
} from '../contracts/notifier.interface.js';

@Injectable()
export class ConsoleNotifier implements Notifier {
  private readonly logger = new Logger(ConsoleNotifier.name);

  async notify({ recipientId, subject, message }: Notification): Promise<void> {
    this.logger.log(`Para ${recipientId}: ${subject}. ${message}`);
  }
}
