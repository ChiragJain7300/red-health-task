import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
  SendMessageCommand,
} from '@aws-sdk/client-sqs';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { NotificationEvent } from './notification-events';
import type {
  NotificationEventHandler,
  NotificationQueue,
} from './notification-queue.port';

export interface SqsQueueOptions {
  region: string;
  queueUrl: string;
  endpoint?: string;
}

export class SqsNotificationQueue
  implements NotificationQueue, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SqsNotificationQueue.name);
  private readonly client: SQSClient;
  private readonly queueUrl: string;
  private readonly handlers: NotificationEventHandler[] = [];
  private readonly abortController = new AbortController();
  private stopped = false;

  constructor(options: SqsQueueOptions) {
    this.queueUrl = options.queueUrl;
    this.client = new SQSClient({
      region: options.region,
      ...(options.endpoint
        ? {
            endpoint: options.endpoint,
            credentials: {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
            },
          }
        : {}),
    });
  }

  async publish(event: NotificationEvent): Promise<void> {
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: this.queueUrl,
        MessageBody: JSON.stringify(event),
      }),
    );
  }

  subscribe(handler: NotificationEventHandler): void {
    this.handlers.push(handler);
  }

  onModuleInit(): void {
    void this.pollLoop();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    this.abortController.abort();
    this.client.destroy();
  }

  private async pollLoop(): Promise<void> {
    while (!this.stopped) {
      try {
        const response = await this.client.send(
          new ReceiveMessageCommand({
            QueueUrl: this.queueUrl,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 10,
          }),
          { abortSignal: this.abortController.signal },
        );

        const messages = response.Messages ?? [];
        for (const message of messages) {
          if (!message.Body) {
            continue;
          }

          const event = JSON.parse(message.Body) as NotificationEvent;
          for (const handler of this.handlers) {
            await handler(event);
          }

          if (message.ReceiptHandle) {
            await this.client.send(
              new DeleteMessageCommand({
                QueueUrl: this.queueUrl,
                ReceiptHandle: message.ReceiptHandle,
              }),
            );
          }
        }
      } catch (error: unknown) {
        if (this.stopped) {
          break;
        }
        this.logger.error(
          'Error polling SQS notification queue',
          error instanceof Error ? error.stack : String(error),
        );
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }
}
