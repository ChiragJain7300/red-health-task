import { Logger } from '@nestjs/common';
import { AmbulanceType } from '../ambulance/entities/ambulance.entity';
import { BookingPriority } from '../booking/entities/booking.enums';
import { InMemoryNotificationQueue } from './in-memory-notification.queue';
import {
  BookingAssignedEvent,
  BookingCompletedEvent,
  NotificationEventType,
} from './notification-events';
import {
  NotificationConsumer,
  formatSmsNotification,
} from './notification.consumer';

describe('Notifications', () => {
  describe('formatSmsNotification', () => {
    it('formats assigned SMS with ambulance details and ETA', () => {
      const event: BookingAssignedEvent = {
        type: NotificationEventType.BOOKING_ASSIGNED,
        bookingId: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        priority: BookingPriority.CRITICAL,
        destinationHospital: 'Apollo Jubilee',
        ambulanceVehicleNumber: 'TS-09-EM-1003',
        ambulanceType: AmbulanceType.ALS,
        etaMinutes: 6,
        occurredAt: new Date().toISOString(),
      };

      const sms = formatSmsNotification(event);
      expect(sms.phone).toBe('+919800000001');
      expect(sms.message).toContain('TS-09-EM-1003');
      expect(sms.message).toContain('ALS');
      expect(sms.message).toContain('ETA ~6 min');
      expect(sms.message).toContain('Apollo Jubilee');
    });

    it('formats assigned SMS cleanly when etaMinutes is null', () => {
      const event: BookingAssignedEvent = {
        type: NotificationEventType.BOOKING_ASSIGNED,
        bookingId: 'b-2',
        patientName: 'Maya',
        phone: '+919800000002',
        priority: BookingPriority.NORMAL,
        destinationHospital: 'KIMS',
        ambulanceVehicleNumber: 'TS-09-EM-1002',
        ambulanceType: AmbulanceType.BLS,
        etaMinutes: null,
        occurredAt: new Date().toISOString(),
      };

      const sms = formatSmsNotification(event);
      expect(sms.message).not.toContain('ETA');
      expect(sms.message).toContain('TS-09-EM-1002');
    });

    it('formats completed SMS with destination hospital', () => {
      const event: BookingCompletedEvent = {
        type: NotificationEventType.BOOKING_COMPLETED,
        bookingId: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        destinationHospital: 'Apollo Jubilee',
        ambulanceVehicleNumber: 'TS-09-EM-1003',
        occurredAt: new Date().toISOString(),
      };

      const sms = formatSmsNotification(event);
      expect(sms.phone).toBe('+919800000001');
      expect(sms.message).toContain('completed');
      expect(sms.message).toContain('Apollo Jubilee');
    });
  });

  describe('InMemoryNotificationQueue & NotificationConsumer', () => {
    it('delivers published events asynchronously in FIFO order to NotificationConsumer', async () => {
      const queue = new InMemoryNotificationQueue();
      const consumer = new NotificationConsumer(queue);
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      consumer.onModuleInit();

      const assignedEvent: BookingAssignedEvent = {
        type: NotificationEventType.BOOKING_ASSIGNED,
        bookingId: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        priority: BookingPriority.CRITICAL,
        destinationHospital: 'Apollo',
        ambulanceVehicleNumber: 'TS-09-EM-1001',
        ambulanceType: AmbulanceType.ALS,
        etaMinutes: 4,
        occurredAt: new Date().toISOString(),
      };

      const completedEvent: BookingCompletedEvent = {
        type: NotificationEventType.BOOKING_COMPLETED,
        bookingId: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        destinationHospital: 'Apollo',
        ambulanceVehicleNumber: 'TS-09-EM-1001',
        occurredAt: new Date().toISOString(),
      };

      await queue.publish(assignedEvent);
      await queue.publish(completedEvent);

      // Flush setImmediate queue
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));

      expect(logSpy).toHaveBeenCalledTimes(2);
      expect(logSpy.mock.calls[0]?.[0]).toContain('[SMS -> +919800000001]');
      expect(logSpy.mock.calls[0]?.[0]).toContain('TS-09-EM-1001');
      expect(logSpy.mock.calls[1]?.[0]).toContain('[SMS -> +919800000001]');
      expect(logSpy.mock.calls[1]?.[0]).toContain('completed');

      queue.onModuleDestroy();
      logSpy.mockRestore();
    });
  });
});
