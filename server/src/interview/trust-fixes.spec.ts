import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { InterviewService } from './interview.service';
import { InterviewSession } from './entities/interview-session.entity';
import { CacheService } from '../cache/cache.service';
import { UsersService } from '../users/users.service';
import { AIProviderService } from '../common/services/ai-provider.service';

// Tests for the trust fixes: answer key reaches the grader, no invented scores,
// full-input cache keys, and summaries built from real per-question grades.
describe('InterviewService trust fixes', () => {
  let service: InterviewService;

  const mockRepository = { create: jest.fn(), save: jest.fn(), findOne: jest.fn(), find: jest.fn() };
  const mockCache = { get: jest.fn(), set: jest.fn(), del: jest.fn(), cacheUserSession: jest.fn() };
  const mockUsers = { findById: jest.fn(), deductSessionCredit: jest.fn() };
  const mockAI = { complete: jest.fn(), stream: jest.fn() };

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

  describe('evaluateAnswer', () => {
    it('sends the answer key to the grader model', async () => {
      mockAI.complete.mockResolvedValue('{"score": 7, "feedback": "Solid.", "improvement_areas": "Mention indexes."}');

      const result = await service.evaluateAnswer(
        'What is a database index?',
        'It speeds up lookups.',
        'Backend Developer',
        'medium',
        'B-tree structure; faster reads, slower writes; extra storage',
      );

      const [messages, options] = mockAI.complete.mock.calls[0];
      expect(options.purpose).toBe('grader');
      expect(messages[1].content).toContain('B-tree structure; faster reads, slower writes');
      expect(result.score).toBe(7);
    });

    it('returns no score when every grading model fails', async () => {
      mockAI.complete.mockRejectedValue(new Error('All grader models failed'));

      const result = await service.evaluateAnswer('Q?', 'a'.repeat(800), 'Backend Developer');

      expect(result.score).toBeNull();
      expect(result.gradingFailed).toBe(true);
      expect(mockCache.set).not.toHaveBeenCalled();
    });

    it('uses different cache keys for different answers to the same question', async () => {
      mockAI.complete.mockResolvedValue('{"score": 5, "feedback": "ok", "improvement_areas": ""}');
      const longQuestion = 'Explain how you would design a rate limiter for a public API serving many tenants';

      await service.evaluateAnswer(longQuestion, 'Token bucket per tenant in Redis', 'Backend Developer');
      await service.evaluateAnswer(longQuestion, 'I would not rate limit', 'Backend Developer');

      const keys = mockCache.get.mock.calls.map(c => c[0]);
      expect(keys[0]).not.toEqual(keys[1]);
    });

    it('stores null instead of N/A when the model returns no usable score', async () => {
      mockAI.complete.mockResolvedValue('not json at all');

      const result = await service.evaluateAnswer('Q?', 'answer', 'Backend Developer');

      expect(result.score).toBeNull();
    });
  });

  describe('evaluateAnswerStream', () => {
    it('yields an ungraded result when streaming fails', async () => {
      mockAI.stream.mockImplementation(async function* () {
        throw new Error('down');
      });

      const events: any[] = [];
      for await (const e of service.evaluateAnswerStream('Q?', 'a long answer', 'Backend Developer', 'medium', 'key')) {
        events.push(e);
      }

      const done = events.find(e => e.type === 'done');
      expect(done.data.score).toBeNull();
      expect(done.data.gradingFailed).toBe(true);
    });

    it('grades with the grader pool and includes the answer key', async () => {
      mockAI.stream.mockImplementation(async function* () {
        yield 'SCORE: 6\nGood start.\n---\nCover write costs.';
      });

      const events: any[] = [];
      for await (const e of service.evaluateAnswerStream('Q?', 'answer', 'Backend Developer', 'medium', 'KEYPOINT-XYZ')) {
        events.push(e);
      }

      const [messages, purpose] = mockAI.stream.mock.calls[0];
      expect(purpose).toBe('grader');
      expect(messages[1].content).toContain('KEYPOINT-XYZ');
      expect(events.find(e => e.type === 'done').data.score).toBe(6);
    });
  });

  describe('generateInterviewSummary', () => {
    it('builds per-question feedback from stored grades', async () => {
      mockRepository.findOne.mockResolvedValue({
        id: 's1',
        userId: 'u1',
        role: 'Backend Developer',
        difficulty: 'medium',
        questions: ['Q1', 'Q2'],
        answers: ['A1', 'A2'],
        evaluations: [
          { score: 8, feedback: 'Strong on indexing.', improvement_areas: 'Talk about locks.' },
          null,
        ],
      });
      mockRepository.save.mockImplementation(async s => s);
      mockAI.complete.mockResolvedValue('{"strengths": ["Indexing"], "improvements": ["Locks"], "recommendations": "Read DDIA ch.3", "technicalAssessment": "Good"}');

      const summary = await service.generateInterviewSummary('s1', 'u1');

      expect(summary.detailedFeedback[0]).toMatchObject({ score: 8, feedback: 'Strong on indexing.' });
      expect(summary.detailedFeedback[1]).toMatchObject({ score: null, feedback: 'This answer was not graded.' });
      // No overallScore from the model, so it falls back to the average of real grades.
      expect(summary.overallScore).toBe(8);
      expect(mockAI.complete.mock.calls[0][0][1].content).toContain('Per-question grade: 8/10');
    });
  });
});

describe('AIProviderService pools', () => {
  const make = (env: Record<string, string>) =>
    new AIProviderService({ get: (k: string) => env[k] } as unknown as ConfigService);

  it('keeps small models out of the default pools', () => {
    const svc = make({ OPENROUTER_API_KEY: 'x', GROQ_API_KEY: 'y' }) as any;
    const labels = [...svc.pools.grader, ...svc.pools.interviewer].map((e: any) => e.label).join(' ');
    expect(labels).toContain('gemini-3-flash-preview');
    expect(labels).not.toMatch(/3b|8b/i);
  });

  it('honours AI_GRADER_MODELS and drops providers without a key', () => {
    const svc = make({
      GROQ_API_KEY: 'y',
      AI_GRADER_MODELS: 'openrouter/google/gemini-3-flash-preview, groq/llama-3.3-70b-versatile',
    }) as any;
    expect(svc.pools.grader.map((e: any) => e.label)).toEqual(['groq/llama-3.3-70b-versatile']);
  });

  it('throws when no model has a key', () => {
    expect(() => make({})).toThrow(/No usable AI models/);
  });
});
