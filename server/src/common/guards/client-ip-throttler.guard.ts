import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Picks the real visitor's IP for rate limiting.
 *
 * On Render every request reaches the app from 127.0.0.1, so the default
 * tracker (req.ip) put every user in one shared bucket: three people
 * answering at once could rate-limit each other. Render's edge sets the
 * visitor's address in these headers, so use them when present.
 */
export function clientIpFrom(req: any): string {
  const headers = req?.headers ?? {};
  const pick = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const direct = pick(headers['cf-connecting-ip']) || pick(headers['true-client-ip']);
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const forwarded = pick(headers['x-forwarded-for']);
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req?.ip ?? 'unknown';
}

@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return clientIpFrom(req);
  }
}
