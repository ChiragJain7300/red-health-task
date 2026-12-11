import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, ValidateIf } from 'class-validator';
import { BookingStatus } from '../entities/booking.enums';

export class UpdateBookingStatusDto {
  @ApiPropertyOptional({
    description:
      'Target status (must be the exact next status in progression, or "cancelled" before "to_hospital"). Omit to advance to the next linear status.',
    enum: BookingStatus,
    example: BookingStatus.EN_ROUTE,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}
