# Brainrot

> Turn your PDFs into conversations. Stop reading. Start understanding.

Brainrot is an AI-powered study assistant that lets you upload a PDF, Word doc or slide deck — or paste a web page or YouTube link — and actually talk to it. Ask questions, get grounded answers, take auto-generated quizzes, and let the app track what you need to review next.

Built because studying shouldn't feel like a chore.

---

## What it does

Most people highlight PDFs, re-read them three times, and still forget everything by exam day. Brainrot fixes that by turning passive reading into active learning.

**Chat with your document** — ask anything in plain English and get answers pulled directly from the text. No hallucinations, no general internet knowledge — just what's actually in your file.

**Auto-generated quizzes** — hit Quiz on any document and the AI builds 5 multiple choice questions from the content. Answer them and get instant explanations.

**Spaced repetition** — got something wrong? The app remembers. Using the SM-2 algorithm (the same one Anki uses), it schedules those questions to come back at the right time so you actually retain them.

**Review dashboard** — see how many cards are due today, how many you've mastered, and start a focused review session.

**Many kinds of sources** — upload PDF, DOCX or PPTX files (up to 25 MB), or paste a web article or a YouTube video link (the transcript is imported). Everything goes through the same chunking, embedding and RAG pipeline.

**Explain like I'm 5** — flip the ELI5 toggle in chat, or press *Explain simply* under any answer, to get the same grounded answer in plain words with an everyday comparison.

**Streaks, XP and progress** — earn XP for quizzes, reviews and questions, level up, keep a daily streak, and see your XP and quiz accuracy over the last 30 days on the Progress page.

Everything is tied to your account. Your documents, your quiz history, your review schedule. Nobody else sees your stuff.

---

## How the AI works

When you upload a PDF, the text is extracted and split into overlapping 500-word chunks. Each chunk is converted into a vector embedding — a list of numbers representing its meaning — and stored in ChromaDB.

When you ask a question, your question is also converted into an embedding. ChromaDB finds the 3 chunks whose embeddings are closest to your question. Those chunks plus your question are sent to Llama 3.3. The model answers using only that context — grounded, accurate, no guessing.

This is called RAG (Retrieval-Augmented Generation) and it's the same approach used in production AI systems at major companies.

---

## Tech stack

Backend
- Flask, SQLAlchemy, SQLite
- ChromaDB — local vector database
- Sentence Transformers (all-MiniLM-L6-v2) — local embeddings, no API cost
- Groq API (Llama 3.3 70B) — LLM for answers and quiz generation
- python-docx / python-pptx — DOCX and PPTX text extraction
- youtube-transcript-api — YouTube transcripts (no API key)
- trafilatura — clean article text from web pages
- Flask-JWT-Extended — token-based authentication
- bcrypt — password hashing
- SM-2 algorithm — spaced repetition scheduling

Frontend
- React.js, Axios, Lucide React
- React Markdown — renders AI responses with formatting
- Custom CSS — black and white design

---

## Local setup

You'll need Python 3.10+, Node.js 18+, and a free Groq API key from console.groq.com.


Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate

pip install -r requirements.txt
```

Create a `.env` file in the backend folder:

```
GROQ_API_KEY=your_groq_key_here
JWT_SECRET_KEY=any-random-secret-string
```

Start the server:

```bash
python app.py
```

Upgrading an existing install? Just run `pip install -r requirements.txt` again. New database columns and tables are added automatically the next time the server starts, and your data is kept.


Frontend

```bash
cd frontend
npm install
npm start
```

Backend runs on `http://127.0.0.1:5000` and frontend on `http://localhost:3000`.

---

## Project structure

```
brainrot/
├── docker-compose.yml           # production setup: backend + Caddy web server
├── .env.example                 # settings for the deployment
├── DEPLOY_GCP.md                # step-by-step Google Cloud guide
├── deploy/                      # Caddyfile, web image, backup script
├── backend/
│   ├── app.py
│   ├── config.py
│   ├── models.py
│   ├── routes/
│   │   ├── auth.py
│   │   ├── documents.py
│   │   ├── chat.py
│   │   ├── quiz.py
│   │   └── stats.py
│   └── services/
│       ├── parser.py            # PDF / DOCX / PPTX text extraction
│       ├── web_source.py        # web pages + YouTube transcripts (with SSRF guard)
│       ├── chunker.py
│       ├── embeddings.py
│       ├── rag.py               # normal + ELI5 prompts
│       ├── quiz_gen.py
│       ├── spaced_repetition.py
│       └── gamification.py      # XP, levels, streaks
│
└── frontend/
    └── src/
        ├── App.js
        ├── App.css
        ├── App.test.js
        ├── components/
        │   └── ProgressView.js  # streak, level and charts
        └── api/
            └── client.js
```

---

## How XP and streaks work

| Activity | XP |
| --- | --- |
| Correct quiz answer | 10 |
| Correct review card | 8 |
| Finishing a quiz or review | +5 |
| Perfect quiz (3+ questions) | +10 |
| Chat question | 2 (max 20 per day) |

Quiz and review XP is capped at 300 per day each so replaying the same questions can't be farmed. Answers are graded on the server, not in the browser. Level N starts at `50 × (N−1)²` XP. Your streak goes up by one for each day you do anything, and a day is your own local calendar day (the browser sends its UTC offset).

## Known limits of link imports

- YouTube only works for videos that have captions, and YouTube sometimes blocks transcript requests from cloud servers, so it can work locally and fail after deployment.
- Web pages that need JavaScript to show their content, or that are paywalled or behind a login, can't be read.
- The server refuses links to private or internal addresses. If you deploy this publicly, also block outbound traffic to private IP ranges at the network level.

## Deploying

The project is ready to run on a single VM with Docker (Caddy for the website and free HTTPS, gunicorn for the backend, your data on a persistent volume). The full walkthrough for Google Cloud is in [`DEPLOY_GCP.md`](DEPLOY_GCP.md). The short version:

```bash
cp .env.example .env     # add your Groq key, a random JWT secret and your site address
docker compose up -d --build
```

Local development is unchanged: run `python app.py` in `backend` and `npm start` in `frontend`.

## Running the tests

```bash
cd frontend
npm test
```

---

## Why I built this

I am a final-year AIML student and I wanted to build something that actually used the concepts I was learning — not just a wrapper around an API, but a real system with embeddings, vector search, and a proper retrieval pipeline.

The name is intentional. The irony of an app that fixes brainrot by making studying actually engaging felt like the right vibe.



Built with Python, React, and too much curiosity.
