import os
import json
import random
from groq import Groq
from models import Chunk

client = Groq(api_key=os.getenv('GROQ_API_KEY'))


def normalize_questions(questions):
    """Ensure options always have A) B) C) D) prefixes."""
    letters = ['A', 'B', 'C', 'D']
    for q in questions:
        normalized = []
        for i, opt in enumerate(q['options']):
            text = opt.strip()
            for prefix in ['A)', 'B)', 'C)', 'D)', 'A.', 'B.', 'C.', 'D.']:
                if text.startswith(prefix):
                    text = text[len(prefix):].strip()
                    break
            normalized.append(f"{letters[i]}) {text}")
        q['options'] = normalized

        correct = q.get('correct', 'A').strip().upper()
        if len(correct) > 1:
            correct = correct[0]
        q['correct'] = correct

    return questions


def generate_quiz(document_id, num_questions=5):
    all_chunks = Chunk.query.filter_by(document_id=document_id).all()
    
    # Randomly pick different chunks each time
    if len(all_chunks) > 6:
        chunks = random.sample(all_chunks, 6)
    else:
        chunks = all_chunks
    
    # Also shuffle their order
    random.shuffle(chunks)
    if not chunks:
        return []

    context = "\n\n".join([c.text for c in chunks])

    if len(context) > 4000:
        context = context[:4000]

    seed = random.randint(1, 9999)

    prompt = f"""Generate exactly {num_questions} multiple choice questions based on this text.
Use random seed {seed} to ensure variety — generate DIFFERENT questions each time this is called.
Focus on different aspects, concepts, or details from the text each time.
Avoid repeating questions that test the same fact.
Do NOT generate questions about: definitions, introductions, or general overviews.
Instead focus on: specific numbers, methods, results, comparisons, or technical details.
Text:
{context}

Return ONLY this JSON format, nothing else:
[
  {{
    "question": "Question text here?",
    "options": ["First option", "Second option", "Third option", "Fourth option"],
    "correct": "A",
    "explanation": "This is correct because the text clearly states this information."
  }}
]

Important:
- options must be plain text strings without any letter prefix
- correct must be A, B, C, or D only
- explanation must be a non-empty string
- return only the JSON array, no other text
- generate UNIQUE questions different from previous attempts"""

    response = client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[
            {
                "role": "system",
                "content": "You are a quiz generator. Output only valid JSON arrays."
            },
            {
                "role": "user",
                "content": prompt
            }
        ],
        max_tokens=2000,
        temperature=0.9
    )

    raw = response.choices[0].message.content.strip()

    if not raw:
        raise ValueError("Model returned empty response")

    if "```" in raw:
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()

    start = raw.find('[')
    end = raw.rfind(']') + 1
    if start == -1 or end == 0:
        raise ValueError(f"No JSON array found: {raw[:200]}")

    raw = raw[start:end]
    questions = json.loads(raw)
    questions = normalize_questions(questions)
    return questions