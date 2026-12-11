import type { NotificationEvent } from './notification-events';

export const NOTIFICATION_QUEUE = Symbol('NOTIFICATION_QUEUE');

export type NotificationEventHandler = (
  event: NotificationEvent,
) => Promise<void> | void;

export interface NotificationQueue {
  publish(event: NotificationEvent): Promise<void>;
  subscribe(handler: NotificationEventHandler): void;
}
