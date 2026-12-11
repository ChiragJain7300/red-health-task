import { AppDataSource } from '../config/database';
import { seedHyderabadAmbulances } from './seeds/hyderabad-ambulances.seed';

async function runSeed(): Promise<void> {
  await AppDataSource.initialize();
  try {
    const result = await seedHyderabadAmbulances(AppDataSource);
    console.log(
      `Seeded Hyderabad ambulances: inserted=${result.inserted}, total=${result.total}`,
    );
  } finally {
    await AppDataSource.destroy();
  }
}

if (require.main === module) {
  runSeed().catch((error: unknown) => {
    console.error('Failed to seed Hyderabad ambulances:', error);
    process.exitCode = 1;
  });
}
