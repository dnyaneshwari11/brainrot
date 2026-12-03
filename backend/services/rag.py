from services.embeddings import query_similar_chunks
from services.llm import chat_completion

NORMAL_SYSTEM_PROMPT = """You are a helpful study assistant. Answer questions using ONLY the context below from the user's uploaded document. If the answer isn't in the context, say so honestly.

Context from document:
{context}"""

ELI5_SYSTEM_PROMPT = """You are a warm, patient tutor who explains things to a curious 5-year-old.
Take the user's question and explain the answer using ONLY the facts in the context below from their document.

How to explain:
- Use very short sentences and everyday words a young child knows.
- Include ONE fun, concrete everyday comparison (toys, food, animals, playground, etc.).
- Avoid jargon. If a technical term is really needed, give the simple idea first, then the real word in brackets, like: "a tiny helper (called an enzyme)".
- Keep it to about 3-6 short sentences. No long lists, no headings.
- Stay friendly, but never invent facts that are not in the context.
- If the context does not contain the answer, say so in a simple, kind way.

Context from document:
{context}"""


def answer_question(document_id, question, history=None, mode='normal'):
    history = history or []
    relevant_chunks = query_similar_chunks(document_id, question, top_k=3)

    if not relevant_chunks:
        return "I couldn't find relevant content in this document to answer that."

    context = "\n\n---\n\n".join(relevant_chunks)
    prompt = ELI5_SYSTEM_PROMPT if mode == 'eli5' else NORMAL_SYSTEM_PROMPT

    # Build messages with history
    messages = [{"role": "system", "content": prompt.format(context=context)}]

    # Add previous conversation turns
    for turn in history[-6:]:  # last 6 messages to avoid token limits
        if turn.get("role") in ("user", "assistant") and turn.get("content"):
            messages.append({"role": turn["role"], "content": turn["content"]})

    # Add current question
    messages.append({"role": "user", "content": question})

    answer = chat_completion(messages, max_tokens=1500)
    return answer or "Sorry, I couldn't come up with an answer. Please try asking again."
