import { IsNotEmpty, IsString, IsOptional, IsEnum, IsNumber, Min, Max, Length, IsArray, ValidateNested, IsUUID, IsBoolean, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateSessionDto {
  @IsNotEmpty({ message: 'Job role is required' })
  @IsString({ message: 'Job role must be a string' })
  @Length(2, 100, { message: 'Job role must be between 2 and 100 characters' })
  jobRole: string;

  @IsNotEmpty({ message: 'Difficulty level is required' })
  @IsEnum(['easy', 'medium', 'hard'], { message: 'Difficulty must be easy, medium, or hard' })
  difficulty: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  @Length(0, 500, { message: 'Description must be less than 500 characters' })
  description?: string;

  @IsOptional()
  @IsIn(['fresher', 'junior', 'experienced'], { message: 'Experience must be fresher, junior or experienced' })
  experienceLevel?: 'fresher' | 'junior' | 'experienced';

  @IsOptional()
  @IsString({ message: 'Job description must be a string' })
  @Length(0, 4000, { message: 'Job description must be less than 4000 characters' })
  jobDescription?: string;

  @IsOptional()
  @IsString({ message: 'Resume must be a string' })
  @Length(0, 4000, { message: 'Resume must be less than 4000 characters' })
  resumeText?: string;
}

export class UpdateSessionDto {
  @IsOptional()
  @IsArray({ message: 'Questions must be an array' })
  questions?: any[];

  @IsOptional()
  @IsArray({ message: 'Answers must be an array' })
  answers?: any[];

  @IsOptional()
  @IsString({ message: 'Current question must be a string' })
  currentQuestion?: string;

  @IsOptional()
  @IsString({ message: 'Current answer must be a string' })
  currentAnswer?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Score must be a number' })
  @Min(0, { message: 'Score must be at least 0' })
  @Max(100, { message: 'Score must be at most 100' })
  score?: number;

  @IsOptional()
  @IsString({ message: 'Feedback must be a string' })
  feedback?: string;

  @IsOptional()
  @IsBoolean({ message: 'Completed must be a boolean' })
  completed?: boolean;

  @IsOptional()
  summary?: any;
}

export class GenerateQuestionDto {
  @IsNotEmpty({ message: 'Job role is required' })
  @IsString({ message: 'Job role must be a string' })
  @Length(2, 100, { message: 'Job role must be between 2 and 100 characters' })
  jobRole: string;

  @IsNotEmpty({ message: 'Difficulty level is required' })
  @IsEnum(['easy', 'medium', 'hard'], { message: 'Difficulty must be easy, medium, or hard' })
  difficulty: string;

  @IsOptional()
  @IsString({ message: 'Context must be a string' })
  @Length(0, 2000, { message: 'Context must be less than 2000 characters' })
  context?: string;

  @IsOptional()
  @IsString({ message: 'Last answer must be a string' })
  @Length(0, 5000, { message: 'Last answer must be less than 5000 characters' })
  lastAnswer?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Last score must be a number' })
  @Min(1, { message: 'Last score must be at least 1' })
  @Max(10, { message: 'Last score must be at most 10' })
  lastScore?: number;

  @IsOptional()
  @IsNumber({}, { message: 'Question number must be a number' })
  @Min(1, { message: 'Question number must be at least 1' })
  questionNumber?: number;

  // The interview this question is for: the server enforces the free plan's
  // question limit and reads the experience level, job description and resume
  // from it, so the client never resends them.
  @IsOptional()
  @IsUUID('4', { message: 'Session ID must be a valid UUID' })
  sessionId?: string;
}

export class EvaluateAnswerDto {
  @IsNotEmpty({ message: 'Question is required' })
  @IsString({ message: 'Question must be a string' })
  @Length(1, 2000, { message: 'Question must be between 1 and 2000 characters' })
  question: string;

  @IsNotEmpty({ message: 'Answer is required' })
  @IsString({ message: 'Answer must be a string' })
  @Length(1, 5000, { message: 'Answer must be between 1 and 5000 characters' })
  answer: string;

  @IsNotEmpty({ message: 'Job role is required' })
  @IsString({ message: 'Job role must be a string' })
  @Length(2, 100, { message: 'Job role must be between 2 and 100 characters' })
  jobRole: string;

  @IsOptional()
  @IsEnum(['easy', 'medium', 'hard'], { message: 'Difficulty must be easy, medium, or hard' })
  difficulty?: string;

  @IsOptional()
  @IsString({ message: 'Answer key must be a string' })
  @Length(0, 4000, { message: 'Answer key must be less than 4000 characters' })
  answerKey?: string;
  @IsOptional()
  @IsIn(['text', 'code'], { message: 'Answer type must be "text" or "code"' })
  answerType?: 'text' | 'code';

  @IsOptional()
  @IsString({ message: 'Language must be a string' })
  @Length(1, 30, { message: 'Language must be between 1 and 30 characters' })
  language?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Session ID must be a valid UUID' })
  sessionId?: string;
}

export class SessionParamsDto {
  @IsNotEmpty({ message: 'Session ID is required' })
  @IsUUID('4', { message: 'Session ID must be a valid UUID' })
  sessionId: string;
}

export class GenerateSummaryDto {
  @IsNotEmpty({ message: 'Session ID is required' })
  @IsUUID('4', { message: 'Session ID must be a valid UUID' })
  sessionId: string;
}

export class AddQuestionAnswerDto {
  @IsNotEmpty({ message: 'Question is required' })
  @IsString({ message: 'Question must be a string' })
  @Length(1, 2000, { message: 'Question must be between 1 and 2000 characters' })
  question: string;

  @IsNotEmpty({ message: 'Answer is required' })
  @IsString({ message: 'Answer must be a string' })
  @Length(1, 5000, { message: 'Answer must be between 1 and 5000 characters' })
  answer: string;

  @IsOptional()
  evaluation?: any;
}

export class EndSessionDto {
  @IsOptional()
  @IsBoolean({ message: 'Generate summary must be a boolean' })
  generateSummary?: boolean;
}
