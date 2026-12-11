import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Availability, StaffStatus } from '@prisma/client';
import { PageQuery } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const PHONE = /^\+?[0-9 ()-]{6,20}$/;

export class UserListQuery extends PageQuery {
  @IsOptional() @IsEnum(StaffStatus) status?: StaffStatus;
  @IsOptional() @IsUUID() roleId?: string;
}

export class CreateUserDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail() @MaxLength(160) email: string;
  @Transform(trim) @IsString() @Length(1, 80) firstName: string;
  @Transform(trim) @IsString() @Length(1, 80) lastName: string;
  @IsOptional() @Transform(trim) @Matches(PHONE, { message: 'phone must be a valid phone number' }) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) designation?: string;
  @IsOptional() @IsBoolean() performsTasks?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) roleIds?: string[];
  @IsOptional() @IsBoolean() sendInvite?: boolean;
}

export class UpdateUserDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @Matches(PHONE, { message: 'phone must be a valid phone number' }) phone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MaxLength(120) designation?: string | null;
  @IsOptional() @IsBoolean() performsTasks?: boolean;
  @IsOptional() @IsEnum(Availability) availability?: Availability;
}

export class SetRolesDto {
  @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) roleIds: string[];
}

export class UpdateMeDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @Matches(PHONE, { message: 'phone must be a valid phone number' }) phone?: string | null;
  @IsOptional() @IsIn(['en', 'ar']) locale?: 'en' | 'ar';
  @IsOptional() @IsEnum(Availability) availability?: Availability;
}

export class SetAvatarDto {
  @ValidateIf((_, v) => v !== null) @IsUUID() @Type(() => String) fileId: string | null;
}
