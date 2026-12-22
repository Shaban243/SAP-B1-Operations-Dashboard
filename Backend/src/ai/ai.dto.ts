import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class AiHistoryMessageDto {
  @IsIn(['user', 'assistant']) role!: 'user' | 'assistant';
  @IsString() @MaxLength(12000) content!: string;
}

export class AiChatDto {
  @IsString() @MinLength(1) @MaxLength(4000) message!: string;

  /** Earlier turns of this chat, oldest first, so follow-up questions ("open the second one") work. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => AiHistoryMessageDto)
  history?: AiHistoryMessageDto[];
}
