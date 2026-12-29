import { Injectable } from '@nestjs/common';
import type { Clock } from '../contracts/clock.interface.js';

@Injectable()
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
