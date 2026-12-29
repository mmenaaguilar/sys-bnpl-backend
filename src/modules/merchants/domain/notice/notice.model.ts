export type NoticeType = 'order.approved' | 'order.cancelled';

export interface NewNotice {
  readonly id: string;
  readonly merchantId: string;
  readonly orderId: string;
  readonly merchantOrderId: string;
  readonly type: NoticeType;
  readonly createdAt: Date;
}

export interface NoticeData extends NewNotice {
  readonly failures: number;
  readonly nextAttemptAt: Date;
  readonly deliveredAt?: Date;
}
