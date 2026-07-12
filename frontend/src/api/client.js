import axios from 'axios';

const API = axios.create({
  baseURL: 'http://127.0.0.1:5000',
});

// Automatically attach token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const uploadDocument = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return API.post('/api/documents/upload', formData);
};

export const listDocuments = () => API.get('/api/documents');

export const deleteDocument = (documentId) =>
  API.delete(`/api/documents/${documentId}`);

export const sendQuestion = (documentId, question, history = []) =>
  API.post(`/api/chat/${documentId}`, { question, history });

export const generateQuiz = (documentId) =>
  API.post(`/api/quiz/${documentId}/generate`);

export const submitQuizResults = (results) =>
  API.post('/api/quiz/submit', { results });

export const getDueCards = () => API.get('/api/review/due');
export const getReviewStats = () => API.get('/api/review/stats');

// Auth
export const registerUser = (name, email, password) =>
  API.post('/api/auth/register', { name, email, password });

export const loginUser = (email, password) =>
  API.post('/api/auth/login', { email, password });