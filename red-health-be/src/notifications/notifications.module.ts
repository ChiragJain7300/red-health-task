import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InMemoryNotificationQueue } from './in-memory-notification.queue';
import { NotificationConsumer } from './notification.consumer';
import {
  NOTIFICATION_QUEUE,
  type NotificationQueue,
} from './notification-queue.port';
import { SqsNotificationQueue } from './sqs-notification.queue';

@Module({
  providers: [
    {
      provide: NOTIFICATION_QUEUE,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): NotificationQueue => {
        const driver = configService.get<'memory' | 'sqs'>('queueDriver');
        if (driver === 'sqs') {
          const queueUrl = configService.getOrThrow<string>('sqsQueueUrl');
          const region = configService.get<string>('awsRegion') ?? 'ap-south-1';
          const endpoint = configService.get<string>('sqsEndpoint');
          return new SqsNotificationQueue({ region, queueUrl, endpoint });
        }

        return new InMemoryNotificationQueue();
      },
    },
    NotificationConsumer,
  ],
  exports: [NOTIFICATION_QUEUE, NotificationConsumer],
})
export class NotificationsModule {}
