import os
from groq import Groq
from services.embeddings import query_similar_chunks

client = Groq(api_key=os.getenv('GROQ_API_KEY'))


def answer_question(document_id, question, history=[]):
    relevant_chunks = query_similar_chunks(document_id, question, top_k=3)

    if not relevant_chunks:
        return "I couldn't find relevant content in this document to answer that."

    context = "\n\n---\n\n".join(relevant_chunks)

    # Build messages with history
    messages = [
        {
            "role": "system",
            "content": f"""You are a helpful study assistant. Answer questions using ONLY the context below from the user's uploaded document. If the answer isn't in the context, say so honestly.

Context from document:
{context}"""
        }
    ]

    # Add previous conversation turns
    for turn in history[-6:]:  # last 6 messages to avoid token limits
        messages.append({
            "role": turn["role"],
            "content": turn["content"]
        })

    # Add current question
    messages.append({"role": "user", "content": question})

    response = client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=messages,
        max_tokens=500
    )

    return response.choices[0].message.content