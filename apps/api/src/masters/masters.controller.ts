import { Body, Controller, Delete, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermissions } from '../common/decorators';
import { TenantsModule } from '../tenants/tenants';
import { ImportDto, ItemDto, ItemQuery, MasterTypeDto, OptionsQuery, UpdateItemDto, UpdateMasterTypeDto } from './masters.dto';
import { MastersService } from './masters.service';

const sendCsv = (res: Response, file: { filename: string; csv: string }) => {
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="${file.filename}"`);
  res.send(file.csv);
};

@Controller('masters')
export class MastersController {
  constructor(private readonly masters: MastersService) {}

  @Get('types')
  @RequirePermissions('masters.view')
  types() {
    return this.masters.listTypes();
  }

  @Get('types/:key')
  @RequirePermissions('masters.view')
  type(@Param('key') key: string) {
    return this.masters.getType(key);
  }

  @Post('types')
  @RequirePermissions('masters.manage')
  createType(@Body() dto: MasterTypeDto) {
    return this.masters.createType(dto);
  }

  @Patch('types/:key')
  @RequirePermissions('masters.manage')
  updateType(@Param('key') key: string, @Body() dto: UpdateMasterTypeDto) {
    return this.masters.updateType(key, dto);
  }

  @Delete('types/:key')
  @HttpCode(204)
  @RequirePermissions('masters.manage')
  deleteType(@Param('key') key: string) {
    return this.masters.deleteType(key);
  }

  /** Pickers in forms and other screens. Any signed-in staff member may read options. */
  @Get(':type/options')
  options(@Param('type') type: string, @Query() q: OptionsQuery) {
    return this.masters.options(type, q.search, q.ids?.split(',').filter(Boolean).slice(0, 100));
  }

  @Get(':type/export')
  @RequirePermissions('masters.view')
  async export(@Param('type') type: string, @Res() res: Response) {
    sendCsv(res, await this.masters.exportCsv(type));
  }

  @Get(':type/template')
  @RequirePermissions('masters.view')
  @Header('cache-control', 'no-store')
  async template(@Param('type') type: string, @Res() res: Response) {
    sendCsv(res, await this.masters.template(type));
  }

  @Post(':type/import')
  @HttpCode(200)
  @RequirePermissions('masters.manage')
  import(@Param('type') type: string, @Body() dto: ImportDto) {
    return this.masters.importCsv(type, dto.csv, dto.dryRun ?? false);
  }

  @Get(':type/items')
  @RequirePermissions('masters.view')
  list(@Param('type') type: string, @Query() q: ItemQuery) {
    return this.masters.list(type, q);
  }

  @Get(':type/items/:id')
  @RequirePermissions('masters.view')
  get(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.masters.get(type, id);
  }

  @Post(':type/items')
  @RequirePermissions('masters.manage')
  create(@Param('type') type: string, @Body() dto: ItemDto) {
    return this.masters.create(type, dto);
  }

  @Patch(':type/items/:id')
  @RequirePermissions('masters.manage')
  update(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateItemDto) {
    return this.masters.update(type, id, dto);
  }

  @Delete(':type/items/:id')
  @HttpCode(204)
  @RequirePermissions('masters.manage')
  remove(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.masters.remove(type, id);
  }
}

@Module({ imports: [TenantsModule], controllers: [MastersController], providers: [MastersService], exports: [MastersService] })
export class MastersModule {}
