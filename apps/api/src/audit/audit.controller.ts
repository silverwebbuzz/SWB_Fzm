import { Controller, Get, Query } from '@nestjs/common';
import { IsISO8601, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { RequirePermissions } from '../common/decorators';
import { PageQuery } from '../common/pagination';
import { AuditService } from './audit.service';

class AuditListQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(80) action?: string;
  @IsOptional() @IsString() @MaxLength(80) entityType?: string;
  @IsOptional() @IsString() @MaxLength(80) entityId?: string;
  @IsOptional() @IsUUID() actorId?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}

@Controller('audit')
@RequirePermissions('audit.view')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query() q: AuditListQuery) {
    return this.audit.list(q);
  }

  @Get('facets')
  facets() {
    return this.audit.facets();
  }
}
