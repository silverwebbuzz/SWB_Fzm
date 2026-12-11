import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/pagination';
import { MASTER_SECTIONS } from './system-types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class MasterTypeDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{1,39}$/, { message: 'key must be 2-40 lowercase letters, digits or underscores' }) key: string;
  @Transform(trim) @IsString() @Length(2, 80) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsIn(MASTER_SECTIONS) section?: string;
  /** Validated in detail by masterFieldsSchema. */
  @IsOptional() @IsArray() fields?: unknown[];
}

export class UpdateMasterTypeDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsIn(MASTER_SECTIONS) section?: string;
  @IsOptional() @IsArray() fields?: unknown[];
}

export class ItemQuery extends PageQuery {
  @IsOptional() @Transform(bool) @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MaxLength(40) filterField?: string;
  @IsOptional() @IsString() @MaxLength(100) filterValue?: string;
}

export class ItemDto {
  @Transform(trim) @IsString() @Length(1, 60) code: string;
  @Transform(trim) @IsString() @Length(1, 200) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) nameAr?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(-100000) @Max(100000) sortOrder?: number;
  @IsOptional() @IsObject() attributes?: Record<string, unknown>;
}

export class UpdateItemDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 60) code?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(1, 200) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) nameAr?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(-100000) @Max(100000) sortOrder?: number;
  @IsOptional() @IsObject() attributes?: Record<string, unknown>;
}

export class ImportDto {
  @IsString() @MaxLength(20_000_000) csv: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

export class OptionsQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  /** Comma-separated ids to resolve (for showing current values). */
  @IsOptional() @IsString() @MaxLength(4000) ids?: string;
}
