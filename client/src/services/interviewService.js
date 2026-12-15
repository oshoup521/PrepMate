import axios from 'axios';
import { handleApiError } from '../utils/errorHandler';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// Create axios instance with interceptors
const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 10000,
});

// Request interceptor to add auth headers
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');

    
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
apiClient.interceptors.response.use(
  (response) => {

    return response;
  },
  (error) => {

    handleApiError(error);
    return Promise.reject(error);
  }
);

export const interviewService = {
  generateQuestion: async (jobRole, difficulty = 'medium', context = null) => {
    try {
      const response = await apiClient.post('/interview/generate-question', {
        jobRole,
        difficulty,
        context,
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  evaluateAnswer: async (question, answer, jobRole, difficulty, answerKey) => {
    try {
      const response = await apiClient.post('/interview/evaluate-answer', {
        question,
        answer,
        jobRole,
        ...(difficulty ? { difficulty } : {}),
        ...(answerKey ? { answerKey: answerKey.slice(0, 4000) } : {}),
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Streaming helpers — use native fetch so we can consume SSE chunks
  _readSSEStream: async (response, onToken, onDone, onError) => {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith('data: ')) continue;
        try {
          const event = JSON.parse(line.slice(6));
          if (event.type === 'token' && onToken) onToken(event.content);
          else if (event.type === 'done' && onDone) onDone(event.data);
          else if (event.type === 'error' && onError) onError(new Error(event.content));
        } catch {
          // ignore malformed SSE events
        }
      }
    }
  },

  generateQuestionStream: async (jobRole, difficulty = 'medium', context = null, lastAnswer = null, lastScore = null, questionNumber = null, onToken, onDone, onError, { sessionId = null } = {}) => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_URL}/interview/generate-question/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ jobRole, difficulty, context, lastAnswer, lastScore, questionNumber, ...(sessionId ? { sessionId } : {}) }),
      });
      if (!response.ok) {
        // Keep the status and the server's code, so a 402 (free question limit
        // or no credits) shows the packs instead of a made-up question.
        const err = new Error(`HTTP ${response.status}`);
        err.status = response.status;
        try { err.code = (await response.json())?.code; } catch { /* not JSON */ }
        throw err;
      }
      await interviewService._readSSEStream(response, onToken, onDone, onError);
    } catch (error) {
      if (onError) onError(error);
      else throw error;
    }
  },

  evaluateAnswerStream: async (question, answer, jobRole, difficulty, onToken, onDone, onError, answerKey, answerMeta = {}) => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_URL}/interview/evaluate-answer/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          question,
          answer,
          jobRole,
          difficulty,
          ...(answerKey ? { answerKey: answerKey.slice(0, 4000) } : {}),
          ...(answerMeta.answerType === 'code' ? { answerType: 'code' } : {}),
          ...(answerMeta.answerType === 'code' && answerMeta.language ? { language: answerMeta.language } : {}),
          // Lets the server grade against the candidate's level, job description and resume.
          ...(answerMeta.sessionId ? { sessionId: answerMeta.sessionId } : {}),
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await interviewService._readSSEStream(response, onToken, onDone, onError);
    } catch (error) {
      if (onError) onError(error);
      else throw error;
    }
  },

  // Authentication services
  login: async (email, password) => {
    try {
      const response = await apiClient.post('/auth/login', {
        email,
        password,
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  register: async (name, email, password) => {
    try {
      const response = await apiClient.post('/auth/register', {
        name,
        email,
        password,
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Session management
  createSession: async (jobRole, difficulty = 'medium', description = null, setup = null) => {
    try {
      const response = await apiClient.post('/interview/sessions', {
        jobRole,
        difficulty,
        description,
        ...(setup?.experienceLevel ? { experienceLevel: setup.experienceLevel } : {}),
        ...(setup?.jobDescription ? { jobDescription: setup.jobDescription } : {}),
        ...(setup?.resumeText ? { resumeText: setup.resumeText } : {}),
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  getUserSessions: async () => {
    try {
      const response = await apiClient.get('/interview/sessions');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  getSession: async (sessionId) => {
    try {
      const response = await apiClient.get(`/interview/sessions/${sessionId}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  updateSession: async (sessionId, updateData) => {
    try {
      const response = await apiClient.post(`/interview/sessions/${sessionId}/update`, updateData);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  endSession: async (sessionId) => {
    try {
      const response = await apiClient.post(`/interview/sessions/${sessionId}/end`, undefined, { timeout: 60000 });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  addQuestionAnswer: async (sessionId, question, answer, evaluation = null) => {
    try {
      const response = await apiClient.post(`/interview/sessions/${sessionId}/qa`, {
        question,
        answer,
        evaluation,
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  generateSummary: async (sessionId) => {
    try {
      const response = await apiClient.post(`/interview/sessions/${sessionId}/summary`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  getUserProgress: async () => {
    try {
      const response = await apiClient.get('/interview/progress');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  changePassword: async (currentPassword, newPassword) => {
    try {
      const response = await apiClient.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

};

export default interviewService;
