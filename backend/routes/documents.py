import logging
import os
import uuid

from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity
from werkzeug.utils import secure_filename

from models import db, Document, Chunk, QuizQuestion, ReviewCard
from services.parser import extract_text, ExtractionError, SUPPORTED_FILE_TYPES
from services.web_source import fetch_source
from services.chunker import chunk_text
from services.embeddings import add_chunks_to_vector_store

documents_bp = Blueprint('documents', __name__)
log = logging.getLogger(__name__)


def _ingest_text(doc, text):
    """Chunk -> store chunks -> embed into the vector store -> mark the document ready."""
    if not text or not text.strip():
        raise ExtractionError(
            "No readable text found. If this is a scanned document or images only, "
            "it needs OCR first.")
    chunks = chunk_text(text)

    chunk_records = []
    for i, chunk_content in enumerate(chunks):
        chunk = Chunk(document_id=doc.id, text=chunk_content, chunk_index=i)
        db.session.add(chunk)
        db.session.flush()
        chunk_records.append({'id': chunk.id, 'text': chunk_content, 'index': i})

    add_chunks_to_vector_store(doc.id, chunk_records)

    doc.status = 'ready'
    db.session.commit()
    return len(chunks)


def _document_json(doc, num_chunks=None):
    data = {
        'document_id': doc.id,
        'filename': doc.filename,
        'status': doc.status,
        'source_type': doc.source_type,
    }
    if num_chunks is not None:
        data['num_chunks'] = num_chunks
    return data


def _fail_document(doc, delete=False):
    """On failure either drop the half-created document or mark it failed."""
    db.session.rollback()
    if delete:
        Chunk.query.filter_by(document_id=doc.id).delete()
        db.session.delete(doc)
    else:
        doc.status = 'failed'
    db.session.commit()


@documents_bp.route('/api/documents/upload', methods=['POST'])
@jwt_required()
def upload_document():
    user_id = int(get_jwt_identity())

    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Empty filename'}), 400

    original_name = file.filename
    ext = os.path.splitext(original_name)[1].lower()
    if ext not in SUPPORTED_FILE_TYPES:
        return jsonify({
            'error': 'Unsupported file type. Please upload a PDF, DOCX or PPTX file.'
        }), 400

    # Save under a random name (never trust the client's filename on disk) and
    # delete the file once its text is extracted - everything we need lives in the DB.
    upload_folder = current_app.config['UPLOAD_FOLDER']
    os.makedirs(upload_folder, exist_ok=True)
    safe_name = secure_filename(original_name) or f'upload{ext}'
    filepath = os.path.join(upload_folder, f'{uuid.uuid4().hex}_{safe_name}')
    file.save(filepath)

    doc = Document(filename=original_name[:255], status='processing',
                   user_id=user_id, source_type=ext[1:])
    db.session.add(doc)
    db.session.commit()

    try:
        text = extract_text(filepath, ext)
        num_chunks = _ingest_text(doc, text)
        return jsonify(_document_json(doc, num_chunks)), 201

    except ExtractionError as e:
        _fail_document(doc, delete=True)
        return jsonify({'error': str(e)}), 400

    except Exception:
        log.exception('Upload failed for %s', original_name)
        _fail_document(doc)
        return jsonify({'error': 'Something went wrong while processing that file.'}), 500

    finally:
        if os.path.exists(filepath):
            os.remove(filepath)


@documents_bp.route('/api/documents/url', methods=['POST'])
@jwt_required()
def add_document_from_url():
    """Add a web page or a YouTube video (via its transcript) as a document."""
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    url = (data.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'Please paste a link.'}), 400

    try:
        source = fetch_source(url)
    except ExtractionError as e:
        return jsonify({'error': str(e)}), 400
    except Exception:
        log.exception('Fetching %s failed', url)
        return jsonify({'error': "Couldn't import that link."}), 500

    doc = Document(filename=source.title[:255], status='processing', user_id=user_id,
                   source_type=source.source_type, source_url=source.url[:2048])
    db.session.add(doc)
    db.session.commit()

    try:
        num_chunks = _ingest_text(doc, source.text)
        return jsonify(_document_json(doc, num_chunks)), 201

    except ExtractionError as e:
        _fail_document(doc, delete=True)
        return jsonify({'error': str(e)}), 400

    except Exception:
        log.exception('Ingesting %s failed', url)
        _fail_document(doc)
        return jsonify({'error': 'Something went wrong while processing that link.'}), 500


@documents_bp.route('/api/documents', methods=['GET'])
@jwt_required()
def list_documents():
    user_id = int(get_jwt_identity())
    docs = Document.query.filter_by(user_id=user_id).order_by(Document.id.desc()).all()
    return jsonify([
        {
            'id': d.id,
            'filename': d.filename,
            'status': d.status,
            'source_type': d.source_type or 'pdf',
            'source_url': d.source_url,
        }
        for d in docs
    ])


@documents_bp.route('/api/documents/<int:document_id>', methods=['DELETE'])
@jwt_required()
def delete_document(document_id):
    user_id = int(get_jwt_identity())
    doc = Document.query.filter_by(id=document_id, user_id=user_id).first()

    if not doc:
        return jsonify({'error': 'Document not found'}), 404

    try:
        Chunk.query.filter_by(document_id=document_id).delete()
        # Also remove quiz questions + review cards, otherwise they'd keep
        # showing up in the review queue after the document is gone.
        ReviewCard.query.filter_by(document_id=document_id).delete()
        QuizQuestion.query.filter_by(document_id=document_id).delete()

        try:
            from services.embeddings import collection
            collection.delete(where={"document_id": document_id})
        except Exception:
            pass

        db.session.delete(doc)
        db.session.commit()

        return jsonify({'message': 'Deleted successfully'})

    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
