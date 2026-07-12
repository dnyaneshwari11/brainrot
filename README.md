# Brainrot

> Turn your PDFs into conversations. Stop reading. Start understanding.

Brainrot is an AI-powered study assistant that lets you upload any PDF — a research paper, textbook, lecture notes — and actually talk to it. Ask questions, get grounded answers, take auto-generated quizzes, and let the app track what you need to review next.

Built because studying shouldn't feel like a chore.

---

## What it does

Most people highlight PDFs, re-read them three times, and still forget everything by exam day. Brainrot fixes that by turning passive reading into active learning.

**Chat with your document** — ask anything in plain English and get answers pulled directly from the text. No hallucinations, no general internet knowledge — just what's actually in your file.

**Auto-generated quizzes** — hit Quiz on any document and the AI builds 5 multiple choice questions from the content. Answer them and get instant explanations.

**Spaced repetition** — got something wrong? The app remembers. Using the SM-2 algorithm (the same one Anki uses), it schedules those questions to come back at the right time so you actually retain them.

**Review dashboard** — see how many cards are due today, how many you've mastered, and start a focused review session.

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
├── backend/
│   ├── app.py
│   ├── config.py
│   ├── models.py
│   ├── routes/
│   │   ├── auth.py
│   │   ├── documents.py
│   │   ├── chat.py
│   │   └── quiz.py
│   └── services/
│       ├── parser.py
│       ├── chunker.py
│       ├── embeddings.py
│       ├── rag.py
│       ├── quiz_gen.py
│       └── spaced_repetition.py
│
└── frontend/
    └── src/
        ├── App.js
        ├── App.css
        └── api/
            └── client.js
```

---

## Why I built this

I am a final-year AIML student and I wanted to build something that actually used the concepts I was learning — not just a wrapper around an API, but a real system with embeddings, vector search, and a proper retrieval pipeline.

The name is intentional. The irony of an app that fixes brainrot by making studying actually engaging felt like the right vibe.



Built with Python, React, and too much curiosity.
