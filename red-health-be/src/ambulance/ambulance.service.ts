import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ambulance } from './entities/ambulance.entity';

@Injectable()
export class AmbulanceService {
  constructor(
    @InjectRepository(Ambulance)
    private readonly ambulanceRepo: Repository<Ambulance>,
  ) {}

  async findAll(): Promise<Ambulance[]> {
    return this.ambulanceRepo.find({
      order: {
        vehicleNumber: 'ASC',
      },
    });
  }
}
