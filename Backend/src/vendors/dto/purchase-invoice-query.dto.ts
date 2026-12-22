import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { DateRangeDto } from '../../sales/dto/date-range.dto';
export class PurchaseInvoiceQueryDto extends DateRangeDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000) top = 100;
}
 