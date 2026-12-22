import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { usesSampleData } from '../sap/sample/sample-mode';

@Injectable()
export class DevAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    if (usesSampleData(this.config)) {
      // Sample data only, so there is nothing to protect and no token to share.
      req.user = { sub: 'guest', role: this.config.get<string>('DEV_USER_ROLE', 'MANAGEMENT') };
      return true;
    }
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = this.config.get<string>('DEV_BEARER_TOKEN');
    if (!expected || token.length !== expected.length || !constantTimeEqual(token, expected)) {
      throw new UnauthorizedException();
    }
    req.user = { sub: 'dev-user', role: this.config.get<string>('DEV_USER_ROLE', 'MANAGEMENT') };
    return true;
  }
}
function constantTimeEqual(a: string, b: string): boolean {
  let mismatch = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return mismatch === 0;
}