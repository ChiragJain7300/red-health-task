import axios, { AxiosInstance } from 'axios';
import type {
  Ambulance,
  Booking,
  BookingPriority,
  BookingStatus,
  CreateBookingPayload,
  DailyBookingSummary,
  PaginatedBookingsResponse,
} from '@/types/dispatch';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface ParsedApiError {
  statusCode: number | null;
  message: string;
  details: string[];
}

interface NestErrorPayload {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}

export function extractApiError(error: unknown): ParsedApiError {
  if (axios.isAxiosError<NestErrorPayload>(error)) {
    const statusCode = error.response?.status ?? null;
    const payload = error.response?.data;

    if (payload?.message) {
      if (Array.isArray(payload.message)) {
        return {
          statusCode,
          message: payload.message[0] ?? 'Request validation failed',
          details: payload.message,
        };
      }
      return {
        statusCode,
        message: payload.message,
        details: [payload.message],
      };
    }

    if (error.code === 'ECONNABORTED') {
      return {
        statusCode,
        message: 'Request timed out. Check that the API server is running.',
        details: [],
      };
    }

    if (!error.response) {
      return {
        statusCode: null,
        message: `Cannot reach dispatch API at ${API_BASE_URL}.`,
        details: [],
      };
    }

    return {
      statusCode,
      message: error.message || 'Unexpected server error',
      details: [],
    };
  }

  return {
    statusCode: null,
    message: error instanceof Error ? error.message : 'Unexpected error',
    details: [],
  };
}

export interface ListBookingsParams {
  status?: BookingStatus;
  priority?: BookingPriority;
  page?: number;
  limit?: number;
}

export async function fetchBookings(
  params: ListBookingsParams = {},
): Promise<PaginatedBookingsResponse> {
  const response = await apiClient.get<PaginatedBookingsResponse>('/bookings', {
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 100,
      ...(params.status ? { status: params.status } : {}),
      ...(params.priority ? { priority: params.priority } : {}),
    },
  });
  return response.data;
}

export async function fetchBookingById(id: string): Promise<Booking> {
  const response = await apiClient.get<Booking>(`/bookings/${id}`);
  return response.data;
}

export async function createBooking(
  payload: CreateBookingPayload,
): Promise<Booking> {
  const response = await apiClient.post<Booking>('/bookings', payload);
  return response.data;
}

export async function assignAmbulance(bookingId: string): Promise<Booking> {
  const response = await apiClient.post<Booking>(
    `/bookings/${bookingId}/assign`,
  );
  return response.data;
}

export async function updateBookingStatus(
  bookingId: string,
  status?: BookingStatus,
): Promise<Booking> {
  const response = await apiClient.patch<Booking>(
    `/bookings/${bookingId}/status`,
    status ? { status } : {},
  );
  return response.data;
}

export async function fetchAmbulances(): Promise<Ambulance[]> {
  const response = await apiClient.get<Ambulance[]>('/ambulances');
  return response.data;
}

export async function fetchBookingsSummary(): Promise<DailyBookingSummary> {
  const response = await apiClient.get<DailyBookingSummary>('/bookings/summary');
  return response.data;
}
