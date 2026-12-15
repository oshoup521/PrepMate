import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import { InterviewService } from './interview.service';
import { InterviewSession } from './entities/interview-session.entity';
import { CacheService } from '../cache/cache.service';
import { UsersService } from '../users/users.service';
import { AIProviderService } from '../common/services/ai-provider.service';
import { decideAnswerType } from './answer-type';

describe('decideAnswerType', () => {
  it('keeps a "how would you approach" question as text even when tagged code', () => {
    const q = 'How would you approach reading and processing that file efficiently in Python, given it might be too large to fit into memory?';
    expect(decideAnswerType(q, 'code')).toBe('text');
  });

  it('treats "explain/describe/compare" questions as text', () => {
    expect(decideAnswerType('Explain the difference between a process and a thread in Java.', 'code')).toBe('text');
    expect(decideAnswerType('Compare REST and GraphQL for a mobile app.', 'code')).toBe('text');
  });

  it('opens the editor for a clear coding request, whatever the tag', () => {
    expect(decideAnswerType('Write a function that reverses a linked list.', 'text')).toBe('code');
    expect(decideAnswerType('Implement an LRU cache with get and put in O(1).', null)).toBe('code');
    expect(decideAnswerType('Can you write a SQL query to find the second highest salary?', undefined)).toBe('code');
  });

  it('trusts a code tag when the question does not read as a discussion question', () => {
    expect(decideAnswerType('Given an array of integers, return indices of the two numbers that add up to a target.', 'code')).toBe('code');
  });

  it('defaults to text when unsure', () => {
    expect(decideAnswerType('Tell me about a project you are proud of.', null)).toBe('text');
    expect(decideAnswerType('Tell me about a project you are proud of.', undefined)).toBe('text');
  });
});

describe('Free interview question limit', () => {
  let service: InterviewService;
  const mockRepository = { create: jest.fn(), save: jest.fn(), findOne: jest.fn(), find: jest.fn(), update: jest.fn() };
  const mockCache = { get: jest.fn(), set: jest.fn(), del: jest.fn(), cacheUserSession: jest.fn() };
  const mockUsers = { findById: jest.fn(), deductSessionCredit: jest.fn() };
  const mockAI = { complete: jest.fn(), stream: jest.fn() };

  const sessionWith = (n: number) => ({
    id: 'sess-1', userId: 'user-1', completed: false, creditCharged: true,
    questions: Array(n).fill('Q'), answers: Array(n).fill('A'), evaluations: Array(n).fill(null),
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InterviewService,
        { provide: getRepositoryToken(InterviewSession), useValue: mockRepository },
        { provide: CacheService, useValue: mockCache },
        { provide: UsersService, useValue: mockUsers },
        { provide: AIProviderService, useValue: mockAI },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();
    service = module.get(InterviewService);
    mockCache.get.mockResolvedValue(null);
  });

  const expect402 = async (p: Promise<unknown>) => {
    try {
      await p;
      throw new Error('expected a 402');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(402);
      expect(((e as HttpException).getResponse() as any).code).toBe('FREE_QUESTION_LIMIT');
    }
  };

  it('refuses an 11th question for a free user who has answered 10', async () => {
    mockRepository.findOne.mockResolvedValue(sessionWith(10));
    mockUsers.findById.mockResolvedValue({ id: 'user-1', totalSessionCredits: 3 });
    await expect402(service.assertCanAskAnotherQuestion('sess-1', 'user-1'));
  });

  it('allows the 10th question for a free user with 9 answers', async () => {
    mockRepository.findOne.mockResolvedValue(sessionWith(9));
    mockUsers.findById.mockResolvedValue({ id: 'user-1', totalSessionCredits: 3 });
    await expect(service.assertCanAskAnotherQuestion('sess-1', 'user-1')).resolves.toBeUndefined();
  });

  it('lets a paid user keep going past 10', async () => {
    mockRepository.findOne.mockResolvedValue(sessionWith(12));
    mockUsers.findById.mockResolvedValue({ id: 'user-1', totalSessionCredits: 13 });
    await expect(service.assertCanAskAnotherQuestion('sess-1', 'user-1')).resolves.toBeUndefined();
  });

  it('does nothing without a session id (old clients)', async () => {
    await expect(service.assertCanAskAnotherQuestion(undefined, 'user-1')).resolves.toBeUndefined();
    expect(mockRepository.findOne).not.toHaveBeenCalled();
  });

  it('refuses to save an 11th answer for a free user, without charging', async () => {
    mockRepository.findOne.mockResolvedValue(sessionWith(10));
    mockUsers.findById.mockResolvedValue({ id: 'user-1', totalSessionCredits: 3 });
    await expect402(service.addQuestionAnswer('sess-1', 'user-1', 'Q11', 'A11'));
    expect(mockUsers.deductSessionCredit).not.toHaveBeenCalled();
    expect(mockRepository.save).not.toHaveBeenCalled();
  });
});
