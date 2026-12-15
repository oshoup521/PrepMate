import {
  Body,
  Controller,
  Post,
  UseGuards,
  Request,
  Get,
  Param,
  ParseUUIDPipe,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  HttpCode,
  HttpStatus,
  Logger,
  Res,
  HttpException,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiBody } from '@nestjs/swagger';
import { ClientIpThrottlerGuard } from '../common/guards/client-ip-throttler.guard';
import { InterviewService } from './interview.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { 
  CreateSessionDto, 
  UpdateSessionDto, 
  GenerateQuestionDto, 
  EvaluateAnswerDto,
  SessionParamsDto,
  GenerateSummaryDto
} from './dto/interview.dto';

@ApiTags('interview')
@ApiBearerAuth()
@Controller('interview')
@UseGuards(ClientIpThrottlerGuard)
export class InterviewController {
  private readonly logger = new Logger(InterviewController.name);

  constructor(private readonly interviewService: InterviewService) {}

  @ApiOperation({ summary: 'Create a new interview session' })
  @ApiResponse({ status: 201, description: 'Session created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiBody({ type: CreateSessionDto })
  @UseGuards(JwtAuthGuard)
  @Post('sessions')
  @HttpCode(HttpStatus.CREATED)
  async createSession(
    @Request() req,
    @Body() createSessionDto: CreateSessionDto
  ) {
    try {
      this.logger.debug(`Creating session for user: ${req.user.id}`);
      return await this.interviewService.createSession(
        req.user.id, 
        createSessionDto.jobRole, 
        createSessionDto.difficulty,
        createSessionDto.description,
        {
          experienceLevel: createSessionDto.experienceLevel,
          jobDescription: createSessionDto.jobDescription,
          resumeText: createSessionDto.resumeText,
        },
      );
    } catch (error) {
      this.logger.error(`Error creating session: ${error.message}`);
      if (error.message.includes('required') || error.message.includes('validation')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Get all sessions for the authenticated user' })
  @ApiResponse({ status: 200, description: 'Sessions retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  async getUserSessions(@Request() req) {
    try {
      this.logger.debug(`Getting sessions for user: ${req.user.id}`);
      return await this.interviewService.getUserSessions(req.user.id);
    } catch (error) {
      this.logger.error(`Error getting user sessions: ${error.message}`);
      throw error;
    }
  }
  @ApiOperation({ summary: 'Get a specific interview session' })
  @ApiResponse({ status: 200, description: 'Session retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiParam({ name: 'id', description: 'Session UUID' })
  @UseGuards(JwtAuthGuard)
  @Get('sessions/:id')
  async getSession(
    @Request() req, 
    @Param('id', ParseUUIDPipe) sessionId: string
  ) {
    try {
      this.logger.debug(`Getting session: ${sessionId} for user: ${req.user.id}`);
      const session = await this.interviewService.getSession(sessionId, req.user.id);
      return session;
    } catch (error) {
      this.logger.error(`Error getting session: ${error.message}`);
      if (error.message.includes('not found')) {
        throw new NotFoundException('Session not found');
      }
      if (error.message.includes('access denied')) {
        throw new ForbiddenException('Access denied');
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Update an interview session' })
  @ApiResponse({ status: 200, description: 'Session updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiParam({ name: 'id', description: 'Session UUID' })
  @ApiBody({ type: UpdateSessionDto })
  @UseGuards(JwtAuthGuard)
  @Post('sessions/:id/update')
  async updateSession(
    @Request() req,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() updateSessionDto: UpdateSessionDto
  ) {
    try {
      this.logger.debug(`Updating session: ${sessionId} for user: ${req.user.id}`);
      return await this.interviewService.updateSessionData(
        sessionId, 
        req.user.id,
        updateSessionDto
      );
    } catch (error) {
      this.logger.error(`Error updating session: ${error.message}`);
      if (error.message.includes('not found')) {
        throw new NotFoundException('Session not found');
      }
      if (error.message.includes('validation') || error.message.includes('required')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Generate an interview question' })
  @ApiResponse({ status: 200, description: 'Question generated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiBody({ type: GenerateQuestionDto })
  @UseGuards(JwtAuthGuard)
  @Post('generate-question')
  async generateQuestion(
    @Request() req,
    @Body() generateQuestionDto: GenerateQuestionDto
  ) {
    try {
      this.logger.debug(`Generating question for role: ${generateQuestionDto.jobRole}`);
      await this.interviewService.assertCanAskAnotherQuestion(generateQuestionDto.sessionId, req.user.id);
      return await this.interviewService.generateQuestion(
        generateQuestionDto.jobRole,
        generateQuestionDto.difficulty,
        generateQuestionDto.context,
        generateQuestionDto.lastAnswer,
        generateQuestionDto.lastScore,
        generateQuestionDto.questionNumber,
        await this.interviewService.getCandidateProfile(generateQuestionDto.sessionId, req.user.id),
      );
    } catch (error) {
      this.logger.error(`Error generating question: ${error.message}`);
      if (error.message.includes('validation') || error.message.includes('required')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Evaluate an interview answer' })
  @ApiResponse({ status: 200, description: 'Answer evaluated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiBody({ type: EvaluateAnswerDto })
  @UseGuards(JwtAuthGuard)
  @Post('evaluate-answer')
  async evaluateAnswer(
    @Request() req,
    @Body() evaluateAnswerDto: EvaluateAnswerDto
  ) {
    try {
      this.logger.debug(`Evaluating answer for role: ${evaluateAnswerDto.jobRole}`);
      return await this.interviewService.evaluateAnswer(
        evaluateAnswerDto.question,
        evaluateAnswerDto.answer,
        evaluateAnswerDto.jobRole,
        evaluateAnswerDto.difficulty,
        evaluateAnswerDto.answerKey,
        {
          answerType: evaluateAnswerDto.answerType,
          language: evaluateAnswerDto.language,
          profile: await this.interviewService.getCandidateProfile(evaluateAnswerDto.sessionId, req.user.id),
        },
      );
    } catch (error) {
      this.logger.error(`Error evaluating answer: ${error.message}`);
      if (error.message.includes('validation') || error.message.includes('required')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Generate interview summary' })
  @ApiResponse({ status: 200, description: 'Summary generated successfully' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiParam({ name: 'id', description: 'Session UUID' })
  @UseGuards(JwtAuthGuard)
  @Post('sessions/:id/summary')
  async generateSummary(
    @Request() req,
    @Param('id', ParseUUIDPipe) sessionId: string
  ) {
    try {
      this.logger.debug(`Generating summary for session: ${sessionId}`);
      return await this.interviewService.generateInterviewSummary(sessionId, req.user.id);
    } catch (error) {
      this.logger.error(`Error generating summary: ${error.message}`);
      if (error.message.includes('not found')) {
        throw new NotFoundException('Session not found or no data available');
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Stream interview question generation (SSE)' })
  @ApiBody({ type: GenerateQuestionDto })
  @UseGuards(JwtAuthGuard)
  @Post('generate-question/stream')
  async generateQuestionStream(
    @Request() req,
    @Body() generateQuestionDto: GenerateQuestionDto,
    @Res() res: Response,
  ) {
    // Checked before the stream starts so the page gets a real 402 and can
    // show the packs instead of a question.
    try {
      await this.interviewService.assertCanAskAnotherQuestion(generateQuestionDto.sessionId, req.user.id);
    } catch (error) {
      if (error instanceof HttpException) {
        res.status(error.getStatus()).json(error.getResponse());
        return;
      }
      throw error;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      const stream = this.interviewService.generateQuestionStream(
        generateQuestionDto.jobRole,
        generateQuestionDto.difficulty,
        generateQuestionDto.context,
        generateQuestionDto.lastAnswer,
        generateQuestionDto.lastScore,
        generateQuestionDto.questionNumber,
        await this.interviewService.getCandidateProfile(generateQuestionDto.sessionId, req.user.id),
      );
      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      this.logger.error(`Error in question stream: ${error.message}`);
      res.write(`data: ${JSON.stringify({ type: 'error', content: error.message })}\n\n`);
    } finally {
      res.end();
    }
  }

  @ApiOperation({ summary: 'Stream answer evaluation (SSE)' })
  @ApiBody({ type: EvaluateAnswerDto })
  @UseGuards(JwtAuthGuard)
  @Post('evaluate-answer/stream')
  async evaluateAnswerStream(
    @Request() req,
    @Body() evaluateAnswerDto: EvaluateAnswerDto,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      const stream = this.interviewService.evaluateAnswerStream(
        evaluateAnswerDto.question,
        evaluateAnswerDto.answer,
        evaluateAnswerDto.jobRole,
        evaluateAnswerDto.difficulty,
        evaluateAnswerDto.answerKey,
        {
          answerType: evaluateAnswerDto.answerType,
          language: evaluateAnswerDto.language,
          profile: await this.interviewService.getCandidateProfile(evaluateAnswerDto.sessionId, req.user.id),
        },
      );
      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      this.logger.error(`Error in evaluation stream: ${error.message}`);
      res.write(`data: ${JSON.stringify({ type: 'error', content: error.message })}\n\n`);
    } finally {
      res.end();
    }
  }

  @ApiOperation({ summary: 'End interview session with summary generation' })
  @ApiResponse({ status: 200, description: 'Session ended successfully with summary' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiParam({ name: 'id', description: 'Session UUID' })
  @UseGuards(JwtAuthGuard)
  @Post('sessions/:id/end')
  async endSession(
    @Request() req,
    @Param('id', ParseUUIDPipe) sessionId: string
  ) {
    try {
      this.logger.debug(`Ending session: ${sessionId} for user: ${req.user.id}`);
      return await this.interviewService.endInterviewSession(sessionId, req.user.id);    } catch (error) {
      this.logger.error(`Error ending session: ${error.message}`);
      if (error.message.includes('not found')) {
        throw new NotFoundException('Session not found');
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Add question and answer to session' })
  @ApiResponse({ status: 200, description: 'Question and answer added successfully' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiParam({ name: 'id', description: 'Session UUID' })
  @UseGuards(JwtAuthGuard)
  @Post('sessions/:id/qa')
  async addQuestionAnswer(
    @Request() req,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() qaData: { question: string; answer: string; evaluation?: any }
  ) {
    try {
      this.logger.debug(`Adding Q&A to session: ${sessionId} for user: ${req.user.id}`);
      return await this.interviewService.addQuestionAnswer(
        sessionId, 
        req.user.id, 
        qaData.question, 
        qaData.answer, 
        qaData.evaluation
      );
    } catch (error) {
      this.logger.error(`Error adding Q&A: ${error.message}`);
      if (error.message.includes('not found')) {
        throw new NotFoundException('Session not found');
      }
      if (error.message.includes('required')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Get user progress statistics' })
  @ApiResponse({ status: 200, description: 'User progress retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @UseGuards(JwtAuthGuard)
  @Get('progress')
  async getUserProgress(@Request() req) {
    try {
      this.logger.debug(`Getting progress for user: ${req.user.id}`);
      return await this.interviewService.getUserProgress(req.user.id);
    } catch (error) {
      this.logger.error(`Error getting user progress: ${error.message}`);
      throw error;
    }
  }
}
