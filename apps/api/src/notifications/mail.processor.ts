import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { createTransport, Transporter } from 'nodemailer';
import { config } from '../config/config';
import { MAIL_QUEUE, MailJob } from './notifications.service';

/** Sends queued emails. Locally everything lands in Mailpit (http://localhost:8125). */
@Processor(MAIL_QUEUE)
export class MailProcessor extends WorkerHost {
  private readonly log = new Logger(MailProcessor.name);
  private readonly transport: Transporter = createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
  });

  async process(job: Job<MailJob>) {
    const { to, subject, text, html, from, replyTo } = job.data;
    await this.transport.sendMail({ from: from ?? config.MAIL_FROM, replyTo, to, subject, text, html });
    this.log.log(`Mail sent to ${to}: ${subject}`);
  }
}
