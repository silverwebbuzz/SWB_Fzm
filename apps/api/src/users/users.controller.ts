import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, RequirePermissions } from '../common/decorators';
import { CreateUserDto, SetAvatarDto, SetRolesDto, UpdateMeDto, UpdateUserDto, UserListQuery } from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users.view')
  list(@Query() q: UserListQuery) {
    return this.users.list(q);
  }

  @Get(':id')
  @RequirePermissions('users.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @Post()
  @RequirePermissions('users.create')
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users.update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Put(':id/roles')
  @RequirePermissions('users.assign_roles')
  setRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRolesDto, @CurrentUser() actor: AuthUser) {
    return this.users.setRoles(id, dto.roleIds, actor);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermissions('users.deactivate')
  deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.deactivate(id, actor);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermissions('users.deactivate')
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.activate(id);
  }

  @Post(':id/resend-invite')
  @HttpCode(200)
  @RequirePermissions('users.update')
  resendInvite(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.resendInvite(id);
  }

  @Post(':id/password-reset')
  @HttpCode(200)
  @RequirePermissions('users.update')
  passwordReset(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.sendPasswordReset(id);
  }
}

/** The signed-in user's own profile. No extra permission needed. */
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  get(@CurrentUser() actor: AuthUser) {
    return this.users.get(actor.id);
  }

  @Patch()
  update(@CurrentUser() actor: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(actor, dto);
  }

  @Put('avatar')
  setAvatar(@CurrentUser() actor: AuthUser, @Body() dto: SetAvatarDto) {
    return this.users.setAvatar(actor, dto.fileId);
  }
}
