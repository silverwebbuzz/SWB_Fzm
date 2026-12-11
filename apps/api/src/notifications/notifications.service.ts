import { requireTenantId } from '../common/request-context';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { pageArgs, PageQuery } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

export const MAIL_QUEUE = 'mail';

export interface MailJob {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface NotifyInput {
  type: string;
  title: string;
  body: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(MAIL_QUEUE) private readonly mailQueue: Queue<MailJob>,
  ) {}

  /** Creates an in-app notification and, optionally, queues the same message as an email. */
  async notify(userId: string, n: NotifyInput, opts: { email?: boolean } = {}) {
    const created = await this.prisma.notification.create({ data: { tenantId: requireTenantId(), userId, ...n } });
    if (opts.email) {
      const user = await this.prisma.staffUser.findUnique({ where: { id: userId }, select: { email: true } });
      if (user) await this.sendMail({ to: user.email, subject: n.title, text: n.body });
    }
    return created;
  }

  async sendMail(job: MailJob) {
    await this.mailQueue.add('send', job, { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 500, removeOnFail: 1000 });
  }

  async list(userId: string, q: PageQuery & { unread?: boolean }) {
    const where = { userId, readAt: q.unread ? null : undefined };
    const [items, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, total, unread, page: q.page, pageSize: q.pageSize };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async markRead(userId: string, id: string) {
    const res = await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (!res.count) {
      const exists = await this.prisma.notification.count({ where: { id, userId } });
      if (!exists) throw new NotFoundException();
    }
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }
}
