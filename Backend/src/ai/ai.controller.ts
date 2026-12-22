import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { AiChatDto } from './ai.dto';
import { AiService } from './ai.service';
import { requireRole } from '../auth/roles';

@Controller('ai') @UseGuards(DevAuthGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('chat') chat(@Body() dto: AiChatDto, @Req() req: Request) {
    const user = (req as any).user;
    requireRole(user.role, ['MANAGEMENT', 'SALES', 'FINANCE', 'INVENTORY']);
    return this.ai.chat(dto.message, dto.history ?? [], user.sub, user.role);
  }
}