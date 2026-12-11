import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { NotificationEvent } from './notification-events';
import type {
  NotificationEventHandler,
  NotificationQueue,
} from './notification-queue.port';

@Injectable()
export class InMemoryNotificationQueue
  implements NotificationQueue, OnModuleDestroy
{
  private readonly logger = new Logger(InMemoryNotificationQueue.name);
  private readonly pendingEvents: NotificationEvent[] = [];
  private readonly handlers: NotificationEventHandler[] = [];
  private isDraining = false;
  private drainHandle: NodeJS.Immediate | null = null;
  private destroyed = false;

  publish(event: NotificationEvent): Promise<void> {
    if (this.destroyed) {
      return Promise.resolve();
    }

    this.pendingEvents.push(event);
    this.scheduleDrain();
    return Promise.resolve();
  }

  subscribe(handler: NotificationEventHandler): void {
    this.handlers.push(handler);
    if (this.pendingEvents.length > 0) {
      this.scheduleDrain();
    }
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    if (this.drainHandle) {
      clearImmediate(this.drainHandle);
      this.drainHandle = null;
    }
  }

  private scheduleDrain(): void {
    if (this.destroyed || this.isDraining || this.drainHandle) {
      return;
    }

    this.drainHandle = setImmediate(() => {
      this.drainHandle = null;
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.isDraining || this.destroyed) {
      return;
    }

    this.isDraining = true;
    try {
      while (!this.destroyed && this.pendingEvents.length > 0) {
        const event = this.pendingEvents.shift();
        if (!event) {
          continue;
        }

        for (const handler of this.handlers) {
          try {
            await handler(event);
          } catch (error: unknown) {
            this.logger.error(
              `Notification handler failed for event ${event.type} (booking=${event.bookingId})`,
              error instanceof Error ? error.stack : String(error),
            );
          }
        }
      }
    } finally {
      this.isDraining = false;
      if (!this.destroyed && this.pendingEvents.length > 0) {
        this.scheduleDrain();
      }
    }
  }
}
