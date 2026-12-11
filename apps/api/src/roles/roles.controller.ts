import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { RequirePermissions } from '../common/decorators';
import { RoleDto, RolesService, UpdateRoleDto } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions('roles.view')
  list() {
    return this.roles.list();
  }

  @Get('permissions')
  @RequirePermissions('roles.view')
  catalog() {
    return this.roles.catalog();
  }

  @Get('groups')
  @RequirePermissions('roles.view')
  groups() {
    return this.roles.groups();
  }

  @Get(':id')
  @RequirePermissions('roles.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.roles.get(id);
  }

  @Post()
  @RequirePermissions('roles.manage')
  create(@Body() dto: RoleDto) {
    return this.roles.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('roles.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    return this.roles.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('roles.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.roles.remove(id);
  }
}

@Module({ controllers: [RolesController], providers: [RolesService] })
export class RolesModule {}
