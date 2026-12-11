import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { MailProcessor } from './mail.processor';
import { NotificationsController } from './notifications.controller';
import { MAIL_QUEUE, NotificationsService } from './notifications.service';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: MAIL_QUEUE })],
  controllers: [NotificationsController],
  providers: [NotificationsService, MailProcessor],
  exports: [NotificationsService],
})
export class NotificationsModule {}
