def chunk_text(text, chunk_size=500, overlap=50):
    """
    Splits text into overlapping chunks of roughly `chunk_size` words.
    Overlap helps preserve context across chunk boundaries.
    """
    words = text.split()
    chunks = []
    start = 0

    while start < len(words):
        end = start + chunk_size
        chunk = " ".join(words[start:end])
        chunks.append(chunk)
        start += chunk_size - overlap

    return chunks