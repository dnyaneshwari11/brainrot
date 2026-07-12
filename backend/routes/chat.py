from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required
from services.rag import answer_question

chat_bp = Blueprint('chat', __name__)

@chat_bp.route('/api/chat/<int:document_id>', methods=['POST'])
@jwt_required()
def chat(document_id):
    data = request.get_json()
    question = data.get('question')
    history = data.get('history', [])

    if not question:
        return jsonify({'error': 'No question provided'}), 400

    answer = answer_question(document_id, question, history)

    return jsonify({
        'question': question,
        'answer': answer
    })