import os
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import db, Document, Chunk
from services.parser import extract_text_from_pdf
from services.chunker import chunk_text
from services.embeddings import add_chunks_to_vector_store

documents_bp = Blueprint('documents', __name__)


@documents_bp.route('/api/documents/upload', methods=['POST'])
@jwt_required()
def upload_document():
    user_id = int(get_jwt_identity())

    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Empty filename'}), 400

    upload_folder = current_app.config['UPLOAD_FOLDER']
    os.makedirs(upload_folder, exist_ok=True)
    filepath = os.path.join(upload_folder, file.filename)
    file.save(filepath)

    doc = Document(filename=file.filename, status='processing', user_id=user_id)
    db.session.add(doc)
    db.session.commit()

    try:
        text = extract_text_from_pdf(filepath)
        chunks = chunk_text(text)

        chunk_records = []
        for i, chunk_content in enumerate(chunks):
            chunk = Chunk(document_id=doc.id, text=chunk_content, chunk_index=i)
            db.session.add(chunk)
            db.session.flush()
            chunk_records.append({'id': chunk.id, 'text': chunk_content, 'index': i})

        doc.status = 'ready'
        db.session.commit()

        add_chunks_to_vector_store(doc.id, chunk_records)

        return jsonify({
            'document_id': doc.id,
            'filename': doc.filename,
            'status': doc.status,
            'num_chunks': len(chunks)
        }), 201

    except Exception as e:
        doc.status = 'failed'
        db.session.commit()
        return jsonify({'error': str(e)}), 500


@documents_bp.route('/api/documents', methods=['GET'])
@jwt_required()
def list_documents():
    user_id = int(get_jwt_identity())
    docs = Document.query.filter_by(user_id=user_id).all()
    return jsonify([
        {'id': d.id, 'filename': d.filename, 'status': d.status}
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

        try:
            from services.embeddings import collection
            collection.delete(where={"document_id": document_id})
        except Exception:
            pass

        filepath = os.path.join('uploads', doc.filename)
        if os.path.exists(filepath):
            os.remove(filepath)

        db.session.delete(doc)
        db.session.commit()

        return jsonify({'message': 'Deleted successfully'})

    except Exception as e:
        return jsonify({'error': str(e)}), 500