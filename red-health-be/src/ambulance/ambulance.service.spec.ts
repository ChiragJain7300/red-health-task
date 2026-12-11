import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AmbulanceService } from './ambulance.service';
import { Ambulance } from './entities/ambulance.entity';

describe('AmbulanceService', () => {
  let service: AmbulanceService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AmbulanceService,
        {
          provide: getRepositoryToken(Ambulance),
          useValue: {
            find: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AmbulanceService>(AmbulanceService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
