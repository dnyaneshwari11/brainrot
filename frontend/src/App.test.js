import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import ProgressView from './components/ProgressView';
import * as api from './api/client';

// react-markdown is ESM-only, which Jest (via react-scripts 5) can't load; plain text is enough here.
jest.mock('react-markdown', () => ({ children }) => <div>{children}</div>);
jest.mock('./api/client');

const baseDaily = (overrides = {}) =>
  Array.from({ length: 30 }, (_, i) => {
    const d = new Date(2026, 10, 1 + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { date: iso, xp: 0, answered: 0, correct: 0, chat: 0, ...(overrides[i] || {}) };
  });

const STATS = {
  total_xp: 120, level: 2, xp_into_level: 70, xp_for_level: 150,
  current_streak: 4, longest_streak: 6, active_today: true,
  daily: baseDaily({ 27: { xp: 30, answered: 5, correct: 4 }, 28: { xp: 40, answered: 5, correct: 5 }, 29: { xp: 50, chat: 3 } }),
  totals: { answered: 10, correct: 9, chat_questions: 3, active_days: 3 },
};

const DOCS = [
  { id: 1, filename: 'notes.pdf', status: 'ready', source_type: 'pdf' },
  { id: 2, filename: 'Water Cycle Lecture', status: 'ready', source_type: 'youtube', source_url: 'https://youtu.be/x' },
  { id: 3, filename: 'deck.pptx', status: 'ready', source_type: 'pptx' },
];

beforeAll(() => { window.HTMLElement.prototype.scrollIntoView = jest.fn(); });

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.setItem('token', 't');
  localStorage.setItem('user', JSON.stringify({ id: 1, name: 'Dny', email: 'd@x.com' }));
  api.listDocuments.mockResolvedValue({ data: DOCS });
  api.getReviewStats.mockResolvedValue({ data: { total_cards: 0, due_today: 0, mastered: 0, learning: 0 } });
  api.getDueCards.mockResolvedValue({ data: { due_cards: [], count: 0 } });
  api.getStats.mockResolvedValue({ data: STATS });
});
afterEach(() => localStorage.clear());

const openApp = async () => {
  render(<App />);
  await screen.findByText('notes.pdf');
};

// ── ProgressView ──────────────────────────────────────────────────────────────
describe('ProgressView', () => {
  test('shows streak, level progress, totals and both charts', () => {
    render(<ProgressView stats={STATS} onBack={() => {}} />);
    expect(screen.getByText('4')).toBeInTheDocument();                       // streak number
    expect(screen.getByText(/You've studied today/i)).toBeInTheDocument();
    expect(screen.getByText('Level 2')).toBeInTheDocument();
    expect(screen.getByText('70 / 150 XP')).toBeInTheDocument();
    expect(screen.getByText('80 XP to level 3')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();                     // 9/10 accuracy
    expect(screen.getByRole('img', { name: /XP earned per day/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Quiz accuracy per day/i })).toBeInTheDocument();
  });

  test('empty state for a brand-new user, no charts', () => {
    const empty = { ...STATS, total_xp: 0, level: 1, xp_into_level: 0, xp_for_level: 50, current_streak: 0,
      longest_streak: 0, active_today: false, daily: baseDaily(),
      totals: { answered: 0, correct: 0, chat_questions: 0, active_days: 0 } };
    render(<ProgressView stats={empty} onBack={() => {}} />);
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.getByText(/Study today to start a streak/i)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /XP earned/i })).not.toBeInTheDocument();
  });

  test('streak at risk message and singular "day"', () => {
    render(<ProgressView stats={{ ...STATS, current_streak: 1, active_today: false }} onBack={() => {}} />);
    expect(screen.getByText(/keep your streak alive/i)).toBeInTheDocument();
    expect(screen.getByText('day')).toBeInTheDocument();
  });

  test('accuracy chart shows an empty hint when no quizzes taken in the window', () => {
    render(<ProgressView stats={{ ...STATS, daily: baseDaily({ 29: { xp: 5, chat: 2 } }) }} onBack={() => {}} />);
    expect(screen.getByText(/accuracy trend will show up here/i)).toBeInTheDocument();
  });

  test('renders a loader while stats are null', () => {
    render(<ProgressView stats={null} onBack={() => {}} />);
    expect(screen.getByText(/Loading your progress/i)).toBeInTheDocument();
  });
});

// ── App: nav chip + progress page ─────────────────────────────────────────────
describe('XP chip and progress navigation', () => {
  test('nav chip shows streak and level and opens the progress page', async () => {
    await openApp();
    const chip = await screen.findByTitle('4-day streak · 120 XP');
    expect(chip).toHaveTextContent('Lv 2');
    userEvent.click(chip);
    expect(await screen.findByText('Your Progress')).toBeInTheDocument();
    expect(api.getStats).toHaveBeenCalled();
  });
});

// ── App: sources ──────────────────────────────────────────────────────────────
describe('multiple sources', () => {
  test('documents show their source type', async () => {
    await openApp();
    expect(screen.getByText('PDF · Ready')).toBeInTheDocument();
    expect(screen.getByText('YouTube · Ready')).toBeInTheDocument();
    expect(screen.getByText('PowerPoint · Ready')).toBeInTheDocument();
  });

  test('file input now accepts PDF, DOCX and PPTX', async () => {
    const { container } = render(<App />);
    await screen.findByText('notes.pdf');
    expect(container.querySelector('input[type=file]').getAttribute('accept')).toBe('.pdf,.docx,.pptx');
  });

  test('adding a YouTube/web link calls the API and refreshes the list', async () => {
    api.addDocumentFromUrl.mockResolvedValue({ data: { document_id: 9 } });
    await openApp();
    userEvent.click(screen.getByRole('button', { name: /Web link or YouTube/i }));
    const input = screen.getByPlaceholderText('https://...');
    const addBtn = screen.getByRole('button', { name: 'Add' });
    expect(addBtn).toBeDisabled();
    userEvent.type(input, 'https://youtu.be/dQw4w9WgXcQ');
    userEvent.click(addBtn);
    await waitFor(() => expect(api.addDocumentFromUrl).toHaveBeenCalledWith('https://youtu.be/dQw4w9WgXcQ'));
    expect(await screen.findByText(/Added successfully/i)).toBeInTheDocument();
    expect(api.listDocuments.mock.calls.length).toBeGreaterThanOrEqual(2);   // list refreshed
    expect(input).toHaveValue('');
  });

  test('shows the server error message when a link cannot be imported', async () => {
    api.addDocumentFromUrl.mockRejectedValue({ response: { data: { error: 'This video has captions turned off, so there is no transcript to read.' } } });
    await openApp();
    userEvent.click(screen.getByRole('button', { name: /Web link or YouTube/i }));
    userEvent.type(screen.getByPlaceholderText('https://...'), 'https://youtu.be/dQw4w9WgXcQ{enter}');
    expect(await screen.findByText(/captions turned off/i)).toBeInTheDocument();
  });

  test('shows the server error for a bad file upload', async () => {
    api.uploadDocument.mockRejectedValue({ response: { data: { error: 'Unsupported file type. Please upload a PDF, DOCX or PPTX file.' } } });
    const { container } = render(<App />);
    await screen.findByText('notes.pdf');
    userEvent.upload(container.querySelector('input[type=file]'), new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    userEvent.click(await screen.findByRole('button', { name: /Upload & Process/i }));
    expect(await screen.findByText(/Unsupported file type/i)).toBeInTheDocument();
  });
});

// ── App: ELI5 ─────────────────────────────────────────────────────────────────
describe('Explain like I am 5', () => {
  const openChat = async () => {
    await openApp();
    const row = screen.getByText('notes.pdf').closest('.doc-item');
    userEvent.click(within(row).getByRole('button', { name: /Chat/i }));
    await screen.findByPlaceholderText(/Ask anything about your document/i);
  };

  test('toggle switches the mode sent to the API and tags the answer', async () => {
    api.sendQuestion.mockResolvedValue({ data: { answer: 'Cells are tiny rooms.', mode: 'eli5' } });
    await openChat();
    userEvent.click(screen.getByRole('button', { name: /ELI5 off/i }));
    expect(screen.getByRole('button', { name: /ELI5 on/i })).toHaveAttribute('aria-pressed', 'true');
    userEvent.type(screen.getByPlaceholderText(/like you're 5/i), 'What is a cell?{enter}');
    await waitFor(() => expect(api.sendQuestion).toHaveBeenCalledWith(1, 'What is a cell?', expect.any(Array), 'eli5'));
    expect(await screen.findByText('Cells are tiny rooms.')).toBeInTheDocument();
    expect(screen.getByText('Simple mode')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Explain simply/i })).not.toBeInTheDocument();  // already simple
  });

  test('"Explain simply" re-asks the previous question in ELI5 mode', async () => {
    api.sendQuestion
      .mockResolvedValueOnce({ data: { answer: 'Mitochondria produce ATP via oxidative phosphorylation.', mode: 'normal' } })
      .mockResolvedValueOnce({ data: { answer: 'They are like tiny batteries!', mode: 'eli5' } });
    await openChat();

    // The welcome message must NOT offer the button.
    expect(screen.queryByRole('button', { name: /Explain simply/i })).not.toBeInTheDocument();

    userEvent.type(screen.getByPlaceholderText(/Ask anything about your document/i), 'What do mitochondria do?{enter}');
    await screen.findByText(/oxidative phosphorylation/i);
    expect(api.sendQuestion).toHaveBeenLastCalledWith(1, 'What do mitochondria do?', expect.any(Array), 'normal');

    userEvent.click(await screen.findByRole('button', { name: /Explain simply/i }));
    await waitFor(() => expect(api.sendQuestion).toHaveBeenCalledTimes(2));
    const [, q2, history2, mode2] = api.sendQuestion.mock.calls[1];
    expect(q2).toBe('Explain this simply: What do mitochondria do?');
    expect(mode2).toBe('eli5');
    expect(history2.some(m => m.role === 'assistant' && /oxidative/.test(m.content))).toBe(true);
    expect(await screen.findByText('They are like tiny batteries!')).toBeInTheDocument();
    // original (normal) answer keeps its button, the simple one does not
    expect(screen.getAllByRole('button', { name: /Explain simply/i })).toHaveLength(1);
  });

  test('error replies are shown and excluded from history and the explain button', async () => {
    api.sendQuestion.mockRejectedValueOnce({ response: { data: { error: 'The AI service had a problem. Please try again.' } } })
      .mockResolvedValueOnce({ data: { answer: 'ok', mode: 'normal' } });
    await openChat();
    userEvent.type(screen.getByPlaceholderText(/Ask anything about your document/i), 'hello{enter}');
    expect(await screen.findByText(/AI service had a problem/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Explain simply/i })).not.toBeInTheDocument();
    userEvent.type(screen.getByPlaceholderText(/Ask anything about your document/i), 'again{enter}');
    await waitFor(() => expect(api.sendQuestion).toHaveBeenCalledTimes(2));
    expect(api.sendQuestion.mock.calls[1][2].some(m => /AI service had a problem/.test(m.content))).toBe(false);
  });
});

// ── App: quiz + review rewards ────────────────────────────────────────────────
describe('quiz and review XP', () => {
  const QUIZ = [
    { id: 11, question: 'Q one?', options: ['A) x', 'B) y', 'C) z', 'D) w'], correct: 'B', explanation: 'e1' },
    { id: 12, question: 'Q two?', options: ['A) x', 'B) y', 'C) z', 'D) w'], correct: 'C', explanation: 'e2' },
  ];

  test('quiz sends the picked letters (not correctness) and shows XP + streak + level-up', async () => {
    api.generateQuiz.mockResolvedValue({ data: { questions: QUIZ } });
    api.submitQuizResults.mockResolvedValue({ data: {
      answered: 2, correct: 1, xp_earned: 15, capped: false, streak_extended: true, leveled_up: true,
      stats: { ...STATS, level: 3, current_streak: 5 } } });
    await openApp();
    const row = screen.getByText('notes.pdf').closest('.doc-item');
    userEvent.click(within(row).getByRole('button', { name: /Quiz/i }));
    await screen.findByText('Q one?');
    userEvent.click(screen.getAllByRole('button', { name: /y$/ })[0]);      // Q1: B  (correct)
    userEvent.click(screen.getAllByRole('button', { name: /x$/ })[1]);      // Q2: A  (wrong)
    await waitFor(() => expect(api.submitQuizResults).toHaveBeenCalledTimes(1));
    expect(api.submitQuizResults).toHaveBeenCalledWith(
      [{ question_id: 11, selected: 'B' }, { question_id: 12, selected: 'A' }], 'quiz');
    expect(await screen.findByText('+15 XP')).toBeInTheDocument();
    expect(screen.getByText('5-day streak')).toBeInTheDocument();
    expect(screen.getByText(/Level up! You're level 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retake Quiz' })).toBeInTheDocument();
    expect(api.getStats.mock.calls.length).toBeGreaterThanOrEqual(2);       // refreshed after submit
  });

  test('review session uses question_id (the old id bug) and review mode, no retake button', async () => {
    api.getDueCards.mockResolvedValue({ data: { count: 1, due_cards: [
      { card_id: 5, question_id: 77, document_id: 1, question: 'Due question?', options: ['A) x', 'B) y', 'C) z', 'D) w'],
        correct: 'D', explanation: 'why', interval: 1, repetitions: 0, ease_factor: 2.5 } ] } });
    api.getReviewStats.mockResolvedValue({ data: { total_cards: 1, due_today: 1, mastered: 0, learning: 1 } });
    api.submitQuizResults.mockResolvedValue({ data: { answered: 1, correct: 1, xp_earned: 13, capped: true,
      leveled_up: false, stats: STATS } });
    await openApp();
    userEvent.click(screen.getAllByText('Review')[0]);
    userEvent.click(await screen.findByRole('button', { name: /Start Review Session/i }));
    expect(await screen.findByText('Review Session', { selector: 'h2' })).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /w$/ }));
    await waitFor(() => expect(api.submitQuizResults).toHaveBeenCalledWith([{ question_id: 77, selected: 'D' }], 'review'));
    expect(await screen.findByText('+13 XP')).toBeInTheDocument();
    expect(screen.getByText(/Daily XP limit reached/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retake Quiz' })).not.toBeInTheDocument();
  });
});
