import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AmbulanceController } from './ambulance.controller';
import { AmbulanceService } from './ambulance.service';
import { Ambulance } from './entities/ambulance.entity';

describe('AmbulanceController', () => {
  let controller: AmbulanceController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AmbulanceController],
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

    controller = module.get<AmbulanceController>(AmbulanceController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
