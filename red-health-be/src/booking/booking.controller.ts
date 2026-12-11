import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  BookingService,
  DailyBookingSummary,
  PaginatedBookingsResponse,
} from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { Booking } from './entities/booking.entity';

@ApiTags('bookings')
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new ambulance booking' })
  @ApiCreatedResponse({
    description: 'Booking created in requested status with initial history',
  })
  @ApiBadRequestResponse({
    description: 'Invalid booking input payload',
  })
  create(@Body() createBookingDto: CreateBookingDto): Promise<Booking> {
    return this.bookingService.create(createBookingDto);
  }

  @Get()
  @ApiOperation({
    summary: 'List bookings with optional status/priority filters and paging',
  })
  @ApiOkResponse({
    description: 'Paginated list of bookings ordered with critical first',
  })
  @ApiBadRequestResponse({
    description: 'Invalid query filter or pagination parameter',
  })
  findAll(
    @Query() query: ListBookingsQueryDto,
  ): Promise<PaginatedBookingsResponse> {
    return this.bookingService.findAll(query);
  }

  @Get('summary')
  @ApiOperation({
    summary:
      'Get daily booking counts per status and average minutes from requested to at_pickup',
  })
  @ApiOkResponse({
    description: 'Daily operational summary metrics',
  })
  getSummary(): Promise<DailyBookingSummary> {
    return this.bookingService.getDailySummary();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a single booking with assigned ambulance and status history',
  })
  @ApiParam({
    name: 'id',
    description: 'Booking UUID',
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Booking details with ordered status history',
  })
  @ApiBadRequestResponse({ description: 'Invalid booking UUID' })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookingService.findOne(id);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Atomically assign the nearest eligible available ambulance to a requested booking',
  })
  @ApiParam({
    name: 'id',
    description: 'Booking UUID',
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Booking assigned with ambulance details and ETA',
  })
  @ApiBadRequestResponse({ description: 'Invalid booking UUID' })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  @ApiConflictResponse({
    description: 'Booking not in requested state or no ambulance available',
  })
  assign(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookingService.assign(id);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Advance a booking to its next linear status or cancel before to_hospital',
  })
  @ApiParam({
    name: 'id',
    description: 'Booking UUID',
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Booking status updated and history entry recorded',
  })
  @ApiBadRequestResponse({
    description: 'Invalid booking UUID or invalid status payload',
  })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  @ApiConflictResponse({
    description: 'Disallowed status transition or cancellation',
  })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateBookingStatusDto: UpdateBookingStatusDto = {},
  ): Promise<Booking> {
    return this.bookingService.updateStatus(id, updateBookingStatusDto);
  }
}
