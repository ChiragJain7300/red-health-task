export type AmbulanceType = 'BLS' | 'ALS';
export type AmbulanceStatus = 'available' | 'busy';

export type BookingPriority = 'critical' | 'urgent' | 'normal';

export type BookingStatus =
  | 'requested'
  | 'assigned'
  | 'en_route'
  | 'at_pickup'
  | 'to_hospital'
  | 'completed'
  | 'cancelled';

export interface Ambulance {
  id: string;
  vehicleNumber: string;
  type: AmbulanceType;
  latitude: number;
  longitude: number;
  status: AmbulanceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BookingStatusHistory {
  id: string;
  bookingId: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  changedAt: string;
}

export interface Booking {
  id: string;
  patientName: string;
  phone: string;
  pickupLat: number;
  pickupLng: number;
  destinationHospital: string;
  priority: BookingPriority;
  status: BookingStatus;
  assignedAmbulanceId: string | null;
  assignedAmbulance: Ambulance | null;
  etaMinutes: number | null;
  statusHistory?: BookingStatusHistory[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedBookingsResponse {
  data: Booking[];
  meta: PaginationMeta;
}

export interface DailyBookingSummary {
  date: string;
  totalToday: number;
  countsByStatus: Record<BookingStatus, number>;
  averageMinutesToPickup: number | null;
}

export interface CreateBookingPayload {
  patientName: string;
  phone: string;
  pickupLat: number;
  pickupLng: number;
  destinationHospital: string;
  priority: BookingPriority;
}

export const NEXT_STATUS_MAP: Readonly<Partial<Record<BookingStatus, BookingStatus>>> = {
  requested: 'assigned',
  assigned: 'en_route',
  en_route: 'at_pickup',
  at_pickup: 'to_hospital',
  to_hospital: 'completed',
};

export const CANCELLABLE_STATUSES: ReadonlySet<BookingStatus> = new Set([
  'requested',
  'assigned',
  'en_route',
  'at_pickup',
]);

export const STATUS_LABELS: Record<BookingStatus, string> = {
  requested: 'Requested',
  assigned: 'Assigned',
  en_route: 'En Route',
  at_pickup: 'At Pickup',
  to_hospital: 'To Hospital',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const ACTIVE_STATUSES: BookingStatus[] = [
  'requested',
  'assigned',
  'en_route',
  'at_pickup',
  'to_hospital',
];

export interface HyderabadPreset {
  label: string;
  lat: number;
  lng: number;
  hospital: string;
}

export const HYDERABAD_PRESETS: HyderabadPreset[] = [
  {
    label: 'Jubilee Hills',
    lat: 17.4327,
    lng: 78.4072,
    hospital: 'Apollo Hospital, Jubilee Hills',
  },
  {
    label: 'Banjara Hills',
    lat: 17.4156,
    lng: 78.4347,
    hospital: 'Care Hospital, Banjara Hills',
  },
  {
    label: 'Madhapur',
    lat: 17.4486,
    lng: 78.3908,
    hospital: 'Medicover Hospital, HITEC City',
  },
  {
    label: 'Secunderabad',
    lat: 17.4399,
    lng: 78.4983,
    hospital: 'KIMS Hospital, Secunderabad',
  },
];
