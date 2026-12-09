import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  CatalogService,
  type DestinationOption,
  type OriginOption,
  type TripDetail,
  type TripSummary,
} from './catalog.service';
import { DestinationsQueryDto } from './destinations-query.dto';
import { TripsQueryDto } from './trips-query.dto';

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('origins')
  listOrigins(): Promise<OriginOption[]> {
    return this.catalogService.listOrigins();
  }

  @Get('destinations')
  listDestinations(
    @Query() query: DestinationsQueryDto,
  ): Promise<DestinationOption[]> {
    return this.catalogService.listDestinations(query.origin);
  }

  @Get('trips')
  searchTrips(@Query() query: TripsQueryDto): Promise<TripSummary[]> {
    return this.catalogService.searchTrips(
      query.origin,
      query.destination,
      query.date,
    );
  }

  @Get('trips/:tripId')
  getTrip(@Param('tripId') tripId: string): Promise<TripDetail> {
    return this.catalogService.getTrip(tripId);
  }
}
