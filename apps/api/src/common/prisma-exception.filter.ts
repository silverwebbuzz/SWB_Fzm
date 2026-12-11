import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/** Turns common database errors into clean HTTP responses instead of 500s. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err.code === 'P2002') {
      return res.status(HttpStatus.CONFLICT).json({ statusCode: 409, message: 'A record with this value already exists', fields: err.meta?.target });
    }
    if (err.code === 'P2025') {
      return res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, message: 'Record not found' });
    }
    console.error(err);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Database error' });
  }
}
