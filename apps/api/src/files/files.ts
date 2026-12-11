import { requireTenantId } from '../common/request-context';
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  BadRequestException, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnModuleInit,
  Param, ParseUUIDPipe, Post, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { AuditService } from '../audit/audit.service';
import { AuthCustomer, AuthUser, CurrentUser } from '../common/decorators';
import { config } from '../config/config';
import { PrismaService } from '../prisma/prisma.service';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

/** The first bytes must match the declared type, so a renamed file cannot pass as a PDF or an image. */
export function looksLike(mime: string, buf: Buffer): boolean {
  const starts = (...b: number[]) => b.every((x, i) => buf[i] === x);
  switch (mime) {
    case 'application/pdf': return starts(0x25, 0x50, 0x44, 0x46);
    case 'image/png': return starts(0x89, 0x50, 0x4e, 0x47);
    case 'image/jpeg': return starts(0xff, 0xd8, 0xff);
    case 'image/webp': return starts(0x52, 0x49, 0x46, 0x46) && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    default: return false;
  }
}

/** File storage on S3-compatible object storage (SeaweedFS locally). Files are streamed through the API so every download is access-checked. */
@Injectable()
export class FilesService implements OnModuleInit {
  private readonly log = new Logger(FilesService.name);
  private readonly s3 = new S3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT,
    forcePathStyle: Boolean(config.S3_ENDPOINT),
    credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
  });

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async onModuleInit() {
    // Storage may still be starting; retry in the background instead of blocking boot.
    void this.ensureBucket();
  }

  private async ensureBucket(attempt = 1): Promise<void> {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }));
    } catch {
      try {
        await this.s3.send(new CreateBucketCommand({ Bucket: config.S3_BUCKET }));
        this.log.log(`Created bucket ${config.S3_BUCKET}`);
      } catch (err) {
        if (attempt >= 20) return this.log.error(`Bucket ${config.S3_BUCKET} unavailable: ${(err as Error).message}`);
        await new Promise((r) => setTimeout(r, 3000));
        return this.ensureBucket(attempt + 1);
      }
    }
  }

  async upload(file: Express.Multer.File | undefined, user: AuthUser) {
    return this.save(file, { uploadedById: user.id });
  }

  /** A customer upload on the portal (KYC documents, transfer proofs). */
  async uploadForCustomer(file: Express.Multer.File | undefined, customer: AuthCustomer) {
    return this.save(file, { customerId: customer.id });
  }

  private async save(file: Express.Multer.File | undefined, owner: { uploadedById?: string; customerId?: string }) {
    if (!file) throw new BadRequestException('No file received (field name must be "file")');
    if (!ALLOWED.has(file.mimetype)) throw new BadRequestException('Only PNG, JPEG, WebP and PDF files are allowed');
    if (file.size > MAX_BYTES) throw new BadRequestException('Files must be 10 MB or smaller');
    if (!looksLike(file.mimetype, file.buffer)) throw new BadRequestException('The file content does not match its type');

    const now = new Date();
    const id = randomUUID();
    const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}`;
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    await this.s3.send(new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Body: file.buffer, ContentType: file.mimetype }));

    const saved = await this.prisma.fileObject.create({
      data: { id, tenantId: requireTenantId(), bucket: config.S3_BUCKET, key, originalName: file.originalname.slice(0, 200), mimeType: file.mimetype, size: file.size, sha256, ...owner },
    });
    await this.audit.record({ action: 'file.uploaded', entityType: 'FileObject', entityId: id, summary: `Uploaded ${saved.originalName} (${file.size} bytes)` });
    return saved;
  }

  /** Stores bytes produced by the server itself (generated documents). */
  async storeBuffer(input: { buffer: Buffer; name: string; mimeType: string; requestId?: string; uploadedById?: string; customerId?: string }) {
    const now = new Date();
    const id = randomUUID();
    const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}`;
    const sha256 = createHash('sha256').update(input.buffer).digest('hex');
    await this.s3.send(new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Body: input.buffer, ContentType: input.mimeType }));
    return this.prisma.fileObject.create({
      data: {
        id, tenantId: requireTenantId(), bucket: config.S3_BUCKET, key, originalName: input.name.slice(0, 200), mimeType: input.mimeType,
        size: input.buffer.length, sha256, uploadedById: input.uploadedById, requestId: input.requestId, customerId: input.customerId,
      },
    });
  }

  private async findAllowed(id: string, user: AuthUser) {
    const file = await this.prisma.fileObject.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('File not found');
    const isAvatar = (await this.prisma.staffUser.count({ where: { avatarFileId: id } })) > 0;
    const requestFile = !!file.requestId && ['requests.view', 'tasks.work'].some((p) => user.permissions.includes(p));
    if (file.uploadedById !== user.id && !isAvatar && !requestFile && !user.permissions.includes('files.view_all')) {
      throw new ForbiddenException('You cannot open this file');
    }
    return file;
  }

  meta(id: string, user: AuthUser) {
    return this.findAllowed(id, user);
  }

  async stream(id: string, user: AuthUser, res: Response) {
    return this.send(await this.findAllowed(id, user), res);
  }

  /**
   * Files a customer may open: their own uploads; uploads by customers on requests of their companies; generated
   * documents once the request is completed (released); and their invoices and receipts.
   */
  async findForCustomer(id: string, customer: AuthCustomer) {
    const file = await this.prisma.fileObject.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('File not found');
    if (file.customerId === customer.id) return file;
    const invoice = await this.prisma.invoice.count({ where: { customerId: customer.id, OR: [{ invoiceFileId: id }, { receiptFileId: id }] } });
    if (invoice) return file;
    if (file.requestId) {
      const req = await this.prisma.request.findUnique({ where: { id: file.requestId }, select: { status: true, customerId: true, companyId: true } });
      const member = req && (req.customerId === customer.id || (!!req.companyId && (await this.prisma.companyUser.count({ where: { companyId: req.companyId, customerId: customer.id } })) > 0));
      if (member) {
        if (file.customerId) return file;
        const generated = await this.prisma.generatedDocument.count({ where: { fileId: id, revokedAt: null } });
        if (generated && req.status === 'COMPLETED') return file;
      }
    }
    throw new ForbiddenException('You cannot open this file');
  }

  async streamForCustomer(id: string, customer: AuthCustomer, res: Response) {
    return this.send(await this.findForCustomer(id, customer), res);
  }

  private async send(file: { bucket: string; key: string; originalName: string; mimeType: string; size: number }, res: Response) {
    const obj = await this.s3.send(new GetObjectCommand({ Bucket: file.bucket, Key: file.key }));
    const safeName = file.originalName.replace(/[^\w.\- ]+/g, '_');
    res.setHeader('content-type', file.mimeType);
    res.setHeader('content-length', String(file.size));
    res.setHeader('content-disposition', `inline; filename="${safeName}"`);
    res.setHeader('cache-control', 'private, max-age=300');
    res.setHeader('x-content-type-options', 'nosniff');
    (obj.Body as Readable).pipe(res);
  }
}

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES, files: 1 } }))
  upload(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthUser) {
    return this.files.upload(file, user);
  }

  @Get(':id')
  meta(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.files.meta(id, user);
  }

  @Get(':id/content')
  content(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    return this.files.stream(id, user, res);
  }
}

@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
