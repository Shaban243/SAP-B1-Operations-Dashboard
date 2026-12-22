import { BadRequestException } from '@nestjs/common';

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function assertODataIdentifier(value: string): string {
  if (!SAFE_IDENTIFIER.test(value)) throw new Error(`Unsafe OData identifier: ${value}`);
  return value;
}
export function quoteODataString(value: string): string {
  if (value.length > 100 || /[\u0000-\u001f]/.test(value)) throw new BadRequestException('Invalid identifier.');
  return `'${value.replace(/'/g, "''")}'`;
}
export function isoDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Dates must use YYYY-MM-DD.');
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new BadRequestException('Invalid calendar date.');
  return value;
}
export function safeEntitySet(value: string): string {
  if (!SAFE_IDENTIFIER.test(value)) throw new Error('Invalid configured entity set.');
  return value;
}
export function safeSelect(fields: string): string {
  const list = fields.split(',').map(x => x.trim());
  if (!list.length || list.some(x => !SAFE_IDENTIFIER.test(x))) throw new Error('Invalid configured $select list.');
  return list.join(',');
}