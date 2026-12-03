"""Single place that talks to Groq, so changing models is a one-line (or zero-line) change.

Groq retires models regularly (llama-3.3-70b-versatile was shut down on 2026-08-16).
To switch models without touching code, set GROQ_MODEL in backend/.env, e.g.
    GROQ_MODEL=openai/gpt-oss-120b
Current model list: https://console.groq.com/docs/models
"""
import os
from groq import Groq

MODEL = os.getenv('GROQ_MODEL', 'openai/gpt-oss-120b')

client = Groq(api_key=os.getenv('GROQ_API_KEY'))


def chat_completion(messages, max_tokens=800, temperature=None):
    """Return the reply text for a list of chat messages."""
    kwargs = {'model': MODEL, 'messages': messages, 'max_tokens': max_tokens}
    if temperature is not None:
        kwargs['temperature'] = temperature
    # gpt-oss models "think" before answering and thinking tokens count against
    # max_tokens, so keep thinking short or long answers/JSON can get cut off.
    if MODEL.startswith('openai/gpt-oss'):
        kwargs['reasoning_effort'] = 'low'

    response = client.chat.completions.create(**kwargs)
    return (response.choices[0].message.content or '').strip()
