import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * Lets through only signed-in users whose email is listed in the
 * ADMIN_EMAILS env var (comma-separated). With ADMIN_EMAILS unset, nobody
 * gets through. Use after JwtAuthGuard so req.user is set.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const email = String(req?.user?.email ?? '').trim().toLowerCase();
    const admins = String(process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (email && admins.includes(email)) return true;
    throw new ForbiddenException('Admins only');
  }
}
