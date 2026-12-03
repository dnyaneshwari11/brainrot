import axios from 'axios';
import { handleUnauthorized } from './authGuard';

// Local development talks to Flask on port 5000. In the Docker deployment the site and the API
// share one address, so the build sets REACT_APP_API_URL to an empty string (relative URLs).
// Note `??` (not `||`): an empty string is a valid value here.
const API = axios.create({
  baseURL: process.env.REACT_APP_API_URL ?? 'http://127.0.0.1:5000',
});

// Automatically attach token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Minutes east of UTC (India = 330). Lets the server count streaks by *your* calendar day.
  config.headers['X-Tz-Offset'] = String(-new Date().getTimezoneOffset());
  return config;
});

// Expired / invalid login -> back to the login page
API.interceptors.response.use((response) => response, handleUnauthorized);

export const uploadDocument = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return API.post('/api/documents/upload', formData);
};

// Add a web page or YouTube link (the server detects which one it is)
export const addDocumentFromUrl = (url) =>
  API.post('/api/documents/url', { url });

export const listDocuments = () => API.get('/api/documents');

export const deleteDocument = (documentId) =>
  API.delete(`/api/documents/${documentId}`);

// mode: 'normal' | 'eli5' (explain like I'm 5)
export const sendQuestion = (documentId, question, history = [], mode = 'normal') =>
  API.post(`/api/chat/${documentId}`, { question, history, mode });

export const generateQuiz = (documentId) =>
  API.post(`/api/quiz/${documentId}/generate`);

// results: [{ question_id, selected: 'A'|'B'|'C'|'D' }], mode: 'quiz' | 'review'
export const submitQuizResults = (results, mode = 'quiz') =>
  API.post('/api/quiz/submit', { results, mode });

export const getStats = () => API.get('/api/stats');

export const getDueCards = () => API.get('/api/review/due');
export const getReviewStats = () => API.get('/api/review/stats');

// Auth
export const registerUser = (name, email, password) =>
  API.post('/api/auth/register', { name, email, password });

export const loginUser = (email, password) =>
  API.post('/api/auth/login', { email, password });