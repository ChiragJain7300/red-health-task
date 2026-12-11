export enum BookingPriority {
  CRITICAL = 'critical',
  URGENT = 'urgent',
  NORMAL = 'normal',
}

export enum BookingStatus {
  REQUESTED = 'requested',
  ASSIGNED = 'assigned',
  EN_ROUTE = 'en_route',
  AT_PICKUP = 'at_pickup',
  TO_HOSPITAL = 'to_hospital',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}
