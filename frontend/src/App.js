import { useState, useEffect, useRef } from 'react';
import {
  Brain, FolderOpen, FileText, MessageCircle,
  Zap, Target, Send, ArrowLeft, User, Upload,
  Lightbulb, Trophy, TrendingUp, BookOpen, Trash2,
  RotateCcw, Calendar, LogOut, CheckCircle,
  Flame, Star, Baby, Sparkles, Presentation, Globe, MonitorPlay, Link2
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import {
  uploadDocument, addDocumentFromUrl, listDocuments, sendQuestion,
  generateQuiz, deleteDocument, submitQuizResults,
  getDueCards, getReviewStats, getStats, registerUser, loginUser
} from './api/client';
import ProgressView from './components/ProgressView';
import './App.css';

// How each kind of source is labelled and which icon represents it
const SOURCE_META = {
  pdf: { label: 'PDF', Icon: FileText },
  docx: { label: 'Word', Icon: FileText },
  pptx: { label: 'PowerPoint', Icon: Presentation },
  web: { label: 'Web page', Icon: Globe },
  youtube: { label: 'YouTube', Icon: MonitorPlay },
};
const sourceMeta = (type) => SOURCE_META[type] || SOURCE_META.pdf;

function SourceIcon({ type, ...props }) {
  const { Icon } = sourceMeta(type);
  return <Icon {...props} />;
}

export default function App() {
  // Auth state
  const [authView, setAuthView] = useState('login'); // 'login' | 'register'
  const [user, setUser] = useState(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });

  // App state
  const [view, setView] = useState('home');
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [quizQuestions, setQuizQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [quizDone, setQuizDone] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [reviewStats, setReviewStats] = useState(null);
  const [dueCards, setDueCards] = useState([]);
  const [stats, setStats] = useState(null);          // XP, level, streak, daily activity
  const [uploadTab, setUploadTab] = useState('file'); // 'file' | 'link'
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [eli5, setEli5] = useState(false);            // "explain like I'm 5" mode for chat
  const [quizMode, setQuizMode] = useState('quiz');   // 'quiz' | 'review'
  const [rewards, setRewards] = useState(null);       // XP result shown after a quiz
  const messagesEndRef = useRef(null);

  // Check if already logged in on load
  useEffect(() => {
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchDocuments();
      fetchReviewStats();
      fetchStats();
    }
  }, [user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── AUTH HANDLERS ──
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await loginUser(authForm.email, authForm.password);
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      setUser(res.data.user);
    } catch (err) {
      setAuthError(err.response?.data?.error || 'Login failed. Try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await registerUser(authForm.name, authForm.email, authForm.password);
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      setUser(res.data.user);
      setShowWelcome(true);
    } catch (err) {
      setAuthError(err.response?.data?.error || 'Registration failed. Try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setDocuments([]);
    setStats(null);
    setEli5(false);
    setView('home');
  };

  // ── APP HANDLERS ──
  const fetchDocuments = async () => {
    try {
      const res = await listDocuments();
      setDocuments(res.data);
    } catch (err) { console.error(err); }
  };

  const fetchReviewStats = async () => {
    try {
      const [statsRes, dueRes] = await Promise.all([
        getReviewStats(), getDueCards()
      ]);
      setReviewStats(statsRes.data);
      setDueCards(dueRes.data.due_cards);
    } catch (err) { console.error(err); }
  };

  const fetchStats = async () => {
    try {
      const res = await getStats();
      setStats(res.data);
    } catch (err) { console.error(err); }
  };

  const handleFileChange = (e) => {
    setSelectedFile(e.target.files[0]);
    setStatusMsg('');
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setStatusMsg('');
    setUploadError('');
    try {
      await uploadDocument(selectedFile);
      setStatusMsg('success');
      setSelectedFile(null);
      fetchDocuments();
    } catch (err) {
      setUploadError(err.response?.data?.error || 'Upload failed. Make sure your Flask server is running.');
      setStatusMsg('error');
    } finally {
      setUploading(false);
    }
  };

  const handleAddLink = async () => {
    const url = linkUrl.trim();
    if (!url || uploading) return;
    setUploading(true);
    setStatusMsg('');
    setUploadError('');
    try {
      await addDocumentFromUrl(url);
      setStatusMsg('success');
      setLinkUrl('');
      fetchDocuments();
    } catch (err) {
      setUploadError(err.response?.data?.error || "Couldn't import that link. Make sure your Flask server is running.");
      setStatusMsg('error');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (e, docId) => {
    e.stopPropagation();
    if (!window.confirm('Delete this document?')) return;
    try {
      await deleteDocument(docId);
      fetchDocuments();
    } catch {
      alert('Failed to delete. Try again.');
    }
  };

  const handleSelectDoc = (doc) => {
    if (doc.status !== 'ready') return;
    setSelectedDoc(doc);
    setMessages([{
      role: 'ai',
      text: `Hey! I've read through "${doc.filename}". What would you like to know about it?`
    }]);
    setView('chat');
  };

  const handleStartQuiz = async (doc) => {
    if (doc.status !== 'ready') return;
    setSelectedDoc(doc);
    setView('quiz');
    setQuizMode('quiz');
    setRewards(null);
    setGeneratingQuiz(true);
    setQuizQuestions([]);
    setAnswers({});
    setQuizDone(false);
    try {
      const res = await generateQuiz(doc.id);
      setQuizQuestions(res.data.questions);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to generate quiz. Try again.');
      setView('home');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleAnswer = async (qIndex, option) => {
    if (answers[qIndex] !== undefined) return;
    const newAnswers = { ...answers, [qIndex]: option };
    setAnswers(newAnswers);
    if (Object.keys(newAnswers).length === quizQuestions.length) {
      setQuizDone(true);
      // Review cards come from /api/review/due and carry `question_id` (not `id`).
      // The server grades the picked letter itself, so we only send what was chosen.
      const results = quizQuestions.map((q, i) => ({
        question_id: q.id ?? q.question_id,
        selected: newAnswers[i]?.charAt(0)
      }));
      try {
        const res = await submitQuizResults(results, quizMode);
        setRewards(res.data);
        fetchReviewStats();
        fetchStats();
      } catch (err) { console.error(err); }
    }
  };

  const getScore = () =>
    quizQuestions.filter((q, i) => answers[i]?.startsWith(q.correct)).length;

  // textOverride / modeOverride let the "Explain simply" button send a one-off ELI5 question.
  const handleSend = async (textOverride, modeOverride) => {
    const q = (typeof textOverride === 'string' ? textOverride : question).trim();
    if (!q || !selectedDoc || loading) return;
    const mode = modeOverride || (eli5 ? 'eli5' : 'normal');

    setMessages(prev => [
      ...prev,
      { role: 'user', text: q },
      { role: 'ai', text: '', loading: true }
    ]);
    setQuestion('');
    setLoading(true);
    try {
      const history = messages
        .filter(m => !m.loading && !m.error)
        .map(m => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text }));
      const res = await sendQuestion(selectedDoc.id, q, history, mode);
      setMessages(prev => [
        ...prev.slice(0, -1),
        { role: 'ai', text: res.data.answer, mode: res.data.mode }
      ]);
      fetchStats();
    } catch (err) {
      setMessages(prev => [
        ...prev.slice(0, -1),
        { role: 'ai', text: err.response?.data?.error || 'Something went wrong. Please try again.', error: true }
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Re-ask the question that led to this answer, but in explain-like-I'm-5 mode
  const handleExplainSimply = (index) => {
    for (let j = index - 1; j >= 0; j--) {
      if (messages[j].role === 'user') {
        handleSend(`Explain this simply: ${messages[j].text}`, 'eli5');
        return;
      }
    }
  };

  const canExplainSimply = (msg, i) =>
    i > 0 && msg.role === 'ai' && !msg.loading && !msg.error && msg.mode !== 'eli5';

  const getOptionClass = (q, i, opt) => {
    if (answers[i] === undefined) return '';
    const isCorrect = opt.startsWith(q.correct);
    const isSelected = answers[i] === opt;
    if (isSelected && isCorrect) return 'correct';
    if (isSelected && !isCorrect) return 'wrong';
    if (!isSelected && isCorrect) return 'reveal';
    return '';
  };

  // ── AUTH SCREEN ──
  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-box">
          <div className="auth-logo">
            <Brain size={22} strokeWidth={2.5} />
            Brainrot
          </div>

          {authView === 'login' ? (
            <>
              <h2>Welcome back</h2>
              <p>Log in to continue studying</p>
              {authError && <div className="auth-error">{authError}</div>}
              <form onSubmit={handleLogin}>
                <div className="auth-field">
                  <label>Email</label>
                  <input
                    type="email"
                    placeholder="you@email.com"
                    value={authForm.email}
                    onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                    required
                  />
                </div>
                <div className="auth-field">
                  <label>Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={authForm.password}
                    onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                    required
                  />
                </div>
                <button className="auth-submit" type="submit" disabled={authLoading}>
                  {authLoading ? 'Logging in...' : 'Log in'}
                </button>
              </form>
              <div className="auth-switch">
                Don't have an account?{' '}
                <button onClick={() => { setAuthView('register'); setAuthError(''); }}>
                  Sign up
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>Create account</h2>
              <p>Start learning smarter today</p>
              {authError && <div className="auth-error">{authError}</div>}
              <form onSubmit={handleRegister}>
                <div className="auth-field">
                  <label>Full Name</label>
                  <input
                    type="text"
                    placeholder="Dnyaneshwari Shinde"
                    value={authForm.name}
                    onChange={e => setAuthForm({ ...authForm, name: e.target.value })}
                    required
                  />
                </div>
                <div className="auth-field">
                  <label>Email</label>
                  <input
                    type="email"
                    placeholder="you@email.com"
                    value={authForm.email}
                    onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                    required
                  />
                </div>
                <div className="auth-field">
                  <label>Password</label>
                  <input
                    type="password"
                    placeholder="Min. 6 characters"
                    value={authForm.password}
                    onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                    required
                  />
                </div>
                <button className="auth-submit" type="submit" disabled={authLoading}>
                  {authLoading ? 'Creating account...' : 'Create account'}
                </button>
              </form>
              <div className="auth-switch">
                Already have an account?{' '}
                <button onClick={() => { setAuthView('login'); setAuthError(''); }}>
                  Log in
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ── WELCOME SCREEN ──
  if (showWelcome) {
    return (
      <div className="welcome-screen">
        <div className="welcome-content">
          <h1>Welcome to<br /><span>Brainrot.</span></h1>
          <p className="welcome-name">Hey <strong>{user.name}</strong>, ready to study smarter?</p>

          <div className="welcome-cards">
            <div className="welcome-card">
              <div className="welcome-card-icon">
                <MessageCircle size={18} color="#fff" />
              </div>
              <h3>Chat with PDFs</h3>
              <p>Ask anything about your documents</p>
            </div>
            <div className="welcome-card">
              <div className="welcome-card-icon">
                <Zap size={18} color="#fff" />
              </div>
              <h3>Auto Quiz</h3>
              <p>AI generates MCQs from your notes</p>
            </div>
            <div className="welcome-card">
              <div className="welcome-card-icon">
                <Brain size={18} color="#fff" />
              </div>
              <h3>Spaced Review</h3>
              <p>SM-2 algorithm resurfaces weak topics</p>
            </div>
          </div>

          <button className="welcome-btn" onClick={() => setShowWelcome(false)}>
            Get Started →
          </button>
        </div>
      </div>
    );
  }

  // ── MAIN APP ──
  return (
    <div>
      {/* NAVBAR */}
      <nav className="navbar">
        <div className="nav-logo" onClick={() => setView('home')} style={{ cursor: 'pointer' }}>
          <Brain size={20} strokeWidth={2.5} />
          Brainrot
        </div>
        <div className="nav-links">
          <span className={view === 'home' ? 'active' : ''} onClick={() => setView('home')}>Home</span>
          <span onClick={() => { setView('home'); setTimeout(() => { document.querySelector('.docs-section')?.scrollIntoView({ behavior: 'smooth' }); }, 100); }}>My Docs</span>
          <span className={view === 'review' ? 'active' : ''} onClick={() => { setView('review'); fetchReviewStats(); }}>Review</span>
          <span className={view === 'progress' ? 'active' : ''} onClick={() => { setView('progress'); fetchStats(); }}>Progress</span>
        </div>
        <div className="nav-right">
          {stats && (
            <button
              className={`nav-xp ${stats.current_streak > 0 ? 'lit' : ''}`}
              onClick={() => { setView('progress'); fetchStats(); }}
              title={`${stats.current_streak}-day streak · ${stats.total_xp} XP`}
            >
              <Flame size={14} strokeWidth={2.2} /> {stats.current_streak}
              <span className="nav-xp-sep" />
              <Star size={13} strokeWidth={2.2} /> Lv {stats.level}
            </button>
          )}
          <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginRight: 8 }}>
            {user.name}
          </span>
          <button className="btn-ghost" onClick={handleLogout} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <LogOut size={13} /> Logout
          </button>
        </div>
      </nav>

      {/* HOME VIEW */}
      {view === 'home' && (
        <>
          <div className="hero">
            <div className="hero-badge">✦ AI-Powered Study Assistant</div>
            <h1>Turn your PDFs into<br /><span>conversations.</span></h1>
            <div className="hero-divider" />
            <p>Stop reading. Start understanding. Upload a PDF, Word doc or slides, or paste a web page or YouTube link, and chat with it using AI — grounded in your actual material.</p>
          </div>

          <div className="main-content">
            <div className="source-tabs">
              <button
                className={uploadTab === 'file' ? 'active' : ''}
                onClick={() => { setUploadTab('file'); setStatusMsg(''); }}
              >
                <FolderOpen size={14} /> File
              </button>
              <button
                className={uploadTab === 'link' ? 'active' : ''}
                onClick={() => { setUploadTab('link'); setStatusMsg(''); }}
              >
                <Link2 size={14} /> Web link or YouTube
              </button>
            </div>

            {uploadTab === 'file' ? (
              <>
                <label className={`upload-box ${selectedFile ? 'has-file' : ''}`}>
                  <input type="file" accept=".pdf,.docx,.pptx" onChange={handleFileChange} />
                  <div className="upload-icon-wrap">
                    <FolderOpen size={26} color="#fff" strokeWidth={1.8} />
                  </div>
                  <h3>{selectedFile ? 'File ready to upload' : 'Select a PDF, Word or PowerPoint file'}</h3>
                  <small>{selectedFile ? '' : 'PDF · DOCX · PPTX · up to 25 MB'}</small>
                  {selectedFile && (
                    <div className="file-name">
                      <FileText size={13} style={{ marginRight: 5 }} />
                      {selectedFile.name}
                    </div>
                  )}
                </label>

                {selectedFile && (
                  <button className="upload-cta" onClick={handleUpload} disabled={uploading}>
                    <Upload size={15} style={{ marginRight: 7 }} />
                    {uploading ? 'Processing...' : 'Upload & Process'}
                  </button>
                )}
              </>
            ) : (
              <div className="link-box">
                <div className="upload-icon-wrap">
                  <Globe size={26} color="#fff" strokeWidth={1.8} />
                </div>
                <h3>Paste a link to study from</h3>
                <small>An article or blog post, or a YouTube video that has captions</small>
                <div className="link-input-row">
                  <input
                    type="url"
                    placeholder="https://..."
                    value={linkUrl}
                    onChange={e => setLinkUrl(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleAddLink()}
                    disabled={uploading}
                  />
                  <button className="link-add-btn" onClick={handleAddLink} disabled={uploading || !linkUrl.trim()}>
                    {uploading ? 'Importing...' : 'Add'}
                  </button>
                </div>
              </div>
            )}

            {statusMsg === 'success' && <div className="status-msg success">Added successfully! Select it below to start chatting.</div>}
            {statusMsg === 'error' && <div className="status-msg error">{uploadError || 'Upload failed. Make sure your Flask server is running.'}</div>}

            <div className="doc-chips">
              <div className="chip"><span className="chip-dot" /> Research papers</div>
              <div className="chip"><span className="chip-dot" /> Lecture slides</div>
              <div className="chip"><span className="chip-dot" /> Articles</div>
              <div className="chip"><span className="chip-dot" /> YouTube lectures</div>
            </div>

            <div className="features">
              <div className="feat">
                <div className="feat-icon"><MessageCircle size={18} color="#fff" strokeWidth={1.8} /></div>
                <div className="feat-title">Chat with it</div>
                <div className="feat-desc">Ask questions in plain English</div>
              </div>
              <div className="feat">
                <div className="feat-icon"><Zap size={18} color="#fff" strokeWidth={1.8} /></div>
                <div className="feat-title">Auto quiz</div>
                <div className="feat-desc">Generate MCQs instantly</div>
              </div>
              <div className="feat">
                <div className="feat-icon"><Target size={18} color="#fff" strokeWidth={1.8} /></div>
                <div className="feat-title">Smart answers</div>
                <div className="feat-desc">Grounded in your doc only</div>
              </div>
            </div>

            <div className="stats-bar">
              <div className="stat"><div className="stat-num">100%</div><div className="stat-label">Free</div></div>
              <div className="stat"><div className="stat-num">AI</div><div className="stat-label">Powered</div></div>
              <div className="stat"><div className="stat-num">RAG</div><div className="stat-label">Grounded</div></div>
              <div className="stat"><div className="stat-num">∞</div><div className="stat-label">Questions</div></div>
            </div>

            {documents.length > 0 && (
              <div className="docs-section">
                <div className="section-label">Your Documents</div>
                <div className="doc-list">
                  {documents.map(doc => (
                    <div key={doc.id} className="doc-item">
                      <div className="doc-icon"><SourceIcon type={doc.source_type} size={18} strokeWidth={1.8} /></div>
                      <div className="doc-info">
                        <div className="doc-name">{doc.filename}</div>
                        <div className="doc-meta">{sourceMeta(doc.source_type).label} · {doc.status === 'ready' ? 'Ready' : doc.status}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="doc-action-btn" onClick={() => handleSelectDoc(doc)} disabled={doc.status !== 'ready'}>
                          <MessageCircle size={13} style={{ marginRight: 4 }} />Chat
                        </button>
                        <button className="doc-action-btn quiz" onClick={() => handleStartQuiz(doc)} disabled={doc.status !== 'ready'}>
                          <Zap size={13} style={{ marginRight: 4 }} />Quiz
                        </button>
                        <button className="doc-action-btn delete" onClick={(e) => handleDelete(e, doc.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* CHAT VIEW */}
      {view === 'chat' && selectedDoc && (
        <div className="chat-page">
          <div className="chat-topbar">
            <div className="chat-topbar-left">
              <div className="chat-doc-icon"><SourceIcon type={selectedDoc.source_type} size={18} color="#fff" strokeWidth={1.8} /></div>
              <div>
                <div className="chat-doc-name">{selectedDoc.filename}</div>
                <div className="chat-doc-status"><span className="online-dot" /> AI is ready</div>
              </div>
            </div>
            <div className="chat-topbar-right">
              <button
                className={`eli5-toggle ${eli5 ? 'on' : ''}`}
                onClick={() => setEli5(v => !v)}
                aria-pressed={eli5}
                title="Explain like I'm 5: simple words and everyday examples"
              >
                <Baby size={14} /> ELI5 {eli5 ? 'on' : 'off'}
              </button>
              <button className="back-btn" onClick={() => setView('home')}>
                <ArrowLeft size={14} style={{ marginRight: 5 }} />Back
              </button>
            </div>
          </div>

          <div className="chat-messages">
            {messages.map((msg, i) => (
              <div key={i} className={`message-row ${msg.role}`}>
                <div className={`avatar ${msg.role}`}>
                  {msg.role === 'ai'
                    ? <Brain size={16} color="#fff" strokeWidth={2} />
                    : <User size={16} color="#666" strokeWidth={2} />
                  }
                </div>
                <div className="message-bubble">
                  {msg.loading
                    ? <div className="typing-dots"><span /><span /><span /></div>
                    : <ReactMarkdown>{msg.text}</ReactMarkdown>
                  }
                  {(msg.mode === 'eli5' || canExplainSimply(msg, i)) && (
                    <div className="msg-actions">
                      {msg.mode === 'eli5' && <span className="eli5-tag"><Baby size={11} /> Simple mode</span>}
                      {canExplainSimply(msg, i) && (
                        <button className="explain-btn" onClick={() => handleExplainSimply(i)} disabled={loading}>
                          <Sparkles size={12} /> Explain simply
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="chat-input-area">
            <div className="input-wrapper">
              <input
                type="text"
                placeholder={eli5 ? "Ask anything, I'll explain it like you're 5..." : 'Ask anything about your document...'}
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSend()}
                disabled={loading}
              />
              <button className="send-btn" onClick={() => handleSend()} disabled={loading || !question.trim()}>
                <Send size={16} color="#fff" strokeWidth={2} />
              </button>
            </div>
            <p className="input-hint">Press Enter to send · Answers grounded in your document{eli5 ? ' · ELI5 mode is on' : ''}</p>
          </div>
        </div>
      )}

      {/* QUIZ VIEW */}
      {view === 'quiz' && (
        <div className="quiz-page">
          <div className="quiz-header">
            <div className="quiz-header-left">
              <h2>{quizMode === 'review' ? 'Review Session' : 'Quiz'}</h2>
              <p>{selectedDoc?.filename}</p>
            </div>
            {!generatingQuiz && quizQuestions.length > 0 && (
              <div className="quiz-progress">
                <span>{Object.keys(answers).length}</span> / {quizQuestions.length} answered
              </div>
            )}
            <button className="back-btn" onClick={() => setView('home')}>
              <ArrowLeft size={14} style={{ marginRight: 5 }} />Back
            </button>
          </div>

          {generatingQuiz && (
            <div className="generating">
              <div className="spinner" />
              <h3>Generating your quiz...</h3>
              <p>AI is reading your document and creating questions</p>
            </div>
          )}

          {!generatingQuiz && quizQuestions.map((q, i) => (
            <div key={i} className={`question-card ${answers[i] !== undefined ? 'answered' : ''}`}>
              <div className="question-num">Question {i + 1}</div>
              <div className="question-text">{q.question}</div>
              <div className="options">
                {q.options.map((opt, j) => (
                  <button
                    key={j}
                    className={`option-btn ${getOptionClass(q, i, opt)}`}
                    onClick={() => handleAnswer(i, opt)}
                    disabled={answers[i] !== undefined}
                  >
                    <span className="option-letter">{opt.charAt(0)}</span>
                    {opt.substring(2)}
                  </button>
                ))}
              </div>
              {answers[i] !== undefined && (
                <div className="explanation">
                  <Lightbulb size={14} style={{ marginRight: 6, flexShrink: 0, color: '#888' }} />
                  {q.explanation}
                </div>
              )}
            </div>
          ))}

          {quizDone && (
            <div className="quiz-result">
              <div className="result-label">Your Score</div>
              <div className="result-score">{getScore()}/{quizQuestions.length}</div>
              <h2>
                {getScore() === quizQuestions.length ? (
                  <><Trophy size={22} style={{ marginRight: 8 }} />Perfect!</>
                ) : getScore() >= quizQuestions.length / 2 ? (
                  <><TrendingUp size={22} style={{ marginRight: 8 }} />Good job!</>
                ) : (
                  <><BookOpen size={22} style={{ marginRight: 8 }} />Keep studying!</>
                )}
              </h2>
              <p>You answered {getScore()} out of {quizQuestions.length} questions correctly.</p>
              {rewards && rewards.answered > 0 && (
                <div className="reward-row">
                  <span className="reward-chip xp"><Zap size={13} /> +{rewards.xp_earned} XP</span>
                  {rewards.stats && (
                    <span className="reward-chip"><Flame size={13} /> {rewards.stats.current_streak}-day streak</span>
                  )}
                  {rewards.leveled_up && rewards.stats && (
                    <span className="reward-chip level"><Star size={13} /> Level up! You're level {rewards.stats.level}</span>
                  )}
                </div>
              )}
              {rewards?.capped && (
                <p className="reward-note">Daily XP limit reached for this activity. Your streak still counts!</p>
              )}
              <div className="quiz-actions">
                {quizMode === 'quiz' && (
                  <button className="btn-retake" onClick={() => handleStartQuiz(selectedDoc)}>Retake Quiz</button>
                )}
                <button className="btn-back-home" onClick={() => setView('home')}>Back to Home</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PROGRESS: streaks, XP, charts */}
      {view === 'progress' && (
        <ProgressView
          stats={stats}
          onBack={() => setView('home')}
          onStartReview={() => { setView('review'); fetchReviewStats(); }}
        />
      )}

      {/* REVIEW DASHBOARD */}
      {view === 'review' && (
        <div className="review-page">
          <div className="review-header">
            <div>
              <h2>Review Dashboard</h2>
              <p>Track your progress and review due cards</p>
            </div>
            <button className="back-btn" onClick={() => setView('home')}>
              <ArrowLeft size={14} style={{ marginRight: 5 }} />Back
            </button>
          </div>

          {reviewStats && (
            <div className="stats-grid">
              <div className="stat-card highlight">
                <div className="stat-card-num">{reviewStats.due_today}</div>
                <div className="stat-card-label">Due Today</div>
              </div>
              <div className="stat-card">
                <div className="stat-card-num">{reviewStats.mastered}</div>
                <div className="stat-card-label">Mastered</div>
              </div>
              <div className="stat-card">
                <div className="stat-card-num">{reviewStats.total_cards}</div>
                <div className="stat-card-label">Total Cards</div>
              </div>
            </div>
          )}

          <div className="due-section">
            <h3>
              Due for Review
              {dueCards.length > 0 && <span className="due-badge">{dueCards.length}</span>}
            </h3>
            {dueCards.length === 0 ? (
              <div className="no-due">
                <div className="no-due-icon">
                  <CheckCircle size={48} color="#111" strokeWidth={1.5} />
                </div>
                <h3>You're all caught up!</h3>
                <p>No cards due for review right now. Take a quiz to add more cards.</p>
              </div>
            ) : (
              <>
                {dueCards.map((card, i) => (
                  <div key={i} className="review-card">
                    <div className="review-card-question">{card.question}</div>
                    <div className="review-card-meta">
                      <span><RotateCcw size={11} /> {card.repetitions} reviews</span>
                      <span><Calendar size={11} /> Every {card.interval} day{card.interval > 1 ? 's' : ''}</span>
                    </div>
                  </div>
                ))}
                <button
                  className="start-review-btn"
                  onClick={() => {
                    setQuizQuestions(dueCards);
                    setAnswers({});
                    setQuizDone(false);
                    setQuizMode('review');
                    setRewards(null);
                    setSelectedDoc({ id: dueCards[0].document_id, filename: 'Review Session' });
                    setView('quiz');
                  }}
                >
                  <RotateCcw size={16} />
                  Start Review Session ({dueCards.length} cards)
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}