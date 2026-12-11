import { AmbulanceType } from '../ambulance/entities/ambulance.entity';
import { BookingPriority } from '../booking/entities/booking.enums';

export enum NotificationEventType {
  BOOKING_ASSIGNED = 'booking.assigned',
  BOOKING_COMPLETED = 'booking.completed',
}

export interface BookingAssignedEvent {
  type: NotificationEventType.BOOKING_ASSIGNED;
  bookingId: string;
  patientName: string;
  phone: string;
  priority: BookingPriority;
  destinationHospital: string;
  ambulanceVehicleNumber: string;
  ambulanceType: AmbulanceType;
  etaMinutes: number | null;
  occurredAt: string;
}

export interface BookingCompletedEvent {
  type: NotificationEventType.BOOKING_COMPLETED;
  bookingId: string;
  patientName: string;
  phone: string;
  destinationHospital: string;
  ambulanceVehicleNumber: string | null;
  occurredAt: string;
}

export type NotificationEvent = BookingAssignedEvent | BookingCompletedEvent;
