import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class UpdateEmailSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'time must be HH:MM, e.g. 11:50' }) time?: string;
  @IsOptional() @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) recipients?: string[];
  @IsOptional() @IsIn(['ytd', 'mtd', 'last30', 'today']) period?: 'ytd' | 'mtd' | 'last30' | 'today';
  @IsOptional() @IsString() timeZone?: string;
}

export class SendNowDto {
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) recipients?: string[];
}
