import { ForbiddenException } from '@nestjs/common';
export type Role = 'MANAGEMENT' | 'SALES' | 'FINANCE' | 'INVENTORY';
export function requireRole(actual: string, allowed: Role[]) {
  if (!allowed.includes(actual as Role)) throw new ForbiddenException('Your role cannot access this data.');
}