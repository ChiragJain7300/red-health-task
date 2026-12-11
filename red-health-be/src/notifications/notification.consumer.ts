import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  NotificationEvent,
  NotificationEventType,
} from './notification-events';
import {
  NOTIFICATION_QUEUE,
  type NotificationQueue,
} from './notification-queue.port';

export interface FormattedSms {
  phone: string;
  message: string;
}

export function formatSmsNotification(event: NotificationEvent): FormattedSms {
  if (event.type === NotificationEventType.BOOKING_ASSIGNED) {
    const etaPart =
      event.etaMinutes !== null ? ` (ETA ~${event.etaMinutes} min)` : '';

    return {
      phone: event.phone,
      message: `RED.Health Dispatch: Hi ${event.patientName}, ambulance ${event.ambulanceVehicleNumber} (${event.ambulanceType}) has been assigned${etaPart} and is heading to your pickup. Destination: ${event.destinationHospital}.`,
    };
  }

  return {
    phone: event.phone,
    message: `RED.Health Care: Hi ${event.patientName}, your trip to ${event.destinationHospital} has been completed. Wishing you a swift recovery.`,
  };
}

@Injectable()
export class NotificationConsumer implements OnModuleInit {
  private readonly logger = new Logger(NotificationConsumer.name);

  constructor(
    @Inject(NOTIFICATION_QUEUE)
    private readonly notificationQueue: NotificationQueue,
  ) {}

  onModuleInit(): void {
    this.notificationQueue.subscribe((event) => {
      this.handleEvent(event);
    });
  }

  handleEvent(event: NotificationEvent): void {
    const sms = formatSmsNotification(event);
    this.logger.log(`[SMS -> ${sms.phone}] ${sms.message}`);
  }
}
