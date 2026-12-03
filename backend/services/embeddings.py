import os
import chromadb
from sentence_transformers import SentenceTransformer

# Load the embedding model once (this happens at import time)
model = SentenceTransformer('all-MiniLM-L6-v2')

# Persistent Chroma client - stores data in vector_store/ (or $VECTOR_STORE_PATH)
chroma_client = chromadb.PersistentClient(path=os.getenv("VECTOR_STORE_PATH", "vector_store"))
collection = chroma_client.get_or_create_collection(name="chunks")


def embed_text(text):
    """Convert a piece of text into a vector embedding."""
    return model.encode(text).tolist()


def add_chunks_to_vector_store(document_id, chunks):
    """
    Embeds and stores a list of chunk dicts.
    chunks: list of {'id': chunk_db_id, 'text': chunk_text, 'index': chunk_index}
    """
    ids = [f"doc{document_id}_chunk{c['id']}" for c in chunks]
    texts = [c['text'] for c in chunks]
    embeddings = [embed_text(t) for t in texts]
    metadatas = [{'document_id': document_id, 'chunk_index': c['index']} for c in chunks]

    collection.add(
        ids=ids,
        embeddings=embeddings,
        documents=texts,
        metadatas=metadatas
    )


def query_similar_chunks(document_id, question, top_k=3):
    """
    Finds the most relevant chunks for a question, scoped to one document.
    """
    question_embedding = embed_text(question)

    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=top_k,
        where={"document_id": document_id}
    )

    # results['documents'][0] is a list of matching chunk texts
    return results['documents'][0] if results['documents'] else []