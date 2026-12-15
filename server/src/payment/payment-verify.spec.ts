import * as crypto from 'crypto';
import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PaymentService } from './payment.service';
import { clientIpFrom } from '../common/guards/client-ip-throttler.guard';
import { AdminGuard } from '../common/guards/admin.guard';

const SECRET = 'test_secret';
const sign = (orderId: string, paymentId: string) =>
  crypto.createHmac('sha256', SECRET).update(`${orderId}|${paymentId}`).digest('hex');

describe('PaymentService.verifyAndAddCredits', () => {
  let service: PaymentService;
  const users = { addSessionCredits: jest.fn() };
  const records = { findOne: jest.fn(), insert: jest.fn(), delete: jest.fn() };
  const orders = { fetch: jest.fn(), create: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    const config = { get: (k: string) => (k === 'RAZORPAY_KEY_SECRET' ? SECRET : 'rzp_test_key') };
    service = new PaymentService(config as any, users as any, records as any);
    (service as any).razorpay = { orders };
    records.findOne.mockResolvedValue(null);
    records.insert.mockResolvedValue({});
  });

  const verify = (input: any, userId = 'user-1', orderId = 'order_1', paymentId = 'pay_1') =>
    service.verifyAndAddCredits(userId, orderId, paymentId, sign(orderId, paymentId), input);

  it('adds the credits of the pack that was actually paid for', async () => {
    orders.fetch.mockResolvedValue({ amount: 22500, notes: { userId: 'user-1', sessions: '5' } });
    const res = await verify({ pack: 'starter' });
    expect(res).toEqual({ success: true, sessionsAdded: 5 });
    expect(users.addSessionCredits).toHaveBeenCalledWith('user-1', 5, 'pay_1', 'order_1');
  });

  it('refuses a cheap order presented as a bigger pack', async () => {
    // Paid ₹50 for 1 custom session, then claims the 30-session pack.
    orders.fetch.mockResolvedValue({ amount: 5000, notes: { userId: 'user-1', sessions: '1' } });
    await expect(verify({ pack: 'power' })).rejects.toBeInstanceOf(BadRequestException);
    expect(users.addSessionCredits).not.toHaveBeenCalled();
  });

  it("refuses another user's order", async () => {
    orders.fetch.mockResolvedValue({ amount: 22500, notes: { userId: 'someone-else', sessions: '5' } });
    await expect(verify({ pack: 'starter' })).rejects.toBeInstanceOf(BadRequestException);
    expect(users.addSessionCredits).not.toHaveBeenCalled();
  });

  it('credits an order only once', async () => {
    orders.fetch.mockResolvedValue({ amount: 22500, notes: { userId: 'user-1', sessions: '5' } });
    records.findOne.mockResolvedValue({ sessions: 5 });
    const res = await verify({ pack: 'starter' });
    expect(res.alreadyCredited).toBe(true);
    expect(users.addSessionCredits).not.toHaveBeenCalled();
  });

  it('refuses a bad signature without asking Razorpay', async () => {
    await expect(
      service.verifyAndAddCredits('user-1', 'order_1', 'pay_1', 'deadbeef', { pack: 'starter' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.fetch).not.toHaveBeenCalled();
  });

  it('still accepts orders made before notes were added, when the amount matches', async () => {
    orders.fetch.mockResolvedValue({ amount: 52500, notes: {} });
    const res = await verify({ pack: 'popular' });
    expect(res.sessionsAdded).toBe(15);
  });

  it('stores who the order is for when creating it', async () => {
    orders.create.mockResolvedValue({ id: 'order_9', amount: 22500, currency: 'INR' });
    await service.createOrder('user-1', { pack: 'starter' });
    expect(orders.create.mock.calls[0][0].notes).toEqual({ userId: 'user-1', sessions: '5' });
  });
});

describe('clientIpFrom', () => {
  it("uses the edge's visitor header before the socket address", () => {
    expect(clientIpFrom({ ip: '127.0.0.1', headers: { 'cf-connecting-ip': '203.0.113.7' } })).toBe('203.0.113.7');
    expect(clientIpFrom({ ip: '127.0.0.1', headers: { 'x-forwarded-for': '198.51.100.2, 10.0.0.1' } })).toBe('198.51.100.2');
    expect(clientIpFrom({ ip: '127.0.0.1', headers: {} })).toBe('127.0.0.1');
  });
});

describe('AdminGuard', () => {
  const ctx = (email?: string) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ user: email ? { email } : undefined }) }) }) as unknown as ExecutionContext;
  const original = process.env.ADMIN_EMAILS;
  afterEach(() => { process.env.ADMIN_EMAILS = original; });

  it('lets listed admins in and keeps everyone else out', () => {
    process.env.ADMIN_EMAILS = 'admin@example.com';
    const guard = new AdminGuard();
    expect(guard.canActivate(ctx('Admin@Example.com'))).toBe(true);
    expect(() => guard.canActivate(ctx('user@example.com'))).toThrow(ForbiddenException);
  });

  it('keeps everyone out when no admins are set', () => {
    delete process.env.ADMIN_EMAILS;
    expect(() => new AdminGuard().canActivate(ctx('user@example.com'))).toThrow(ForbiddenException);
  });
});
