import logging
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import Document
from services.rag import answer_question
from services.gamification import award_xp, local_today, summary_for_user, XP_CHAT

chat_bp = Blueprint('chat', __name__)
log = logging.getLogger(__name__)


@chat_bp.route('/api/chat/<int:document_id>', methods=['POST'])
@jwt_required()
def chat(document_id):
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    question = (data.get('question') or '').strip()
    history = data.get('history', [])
    # 'normal' (default) or 'eli5' (explain like I'm 5)
    mode = 'eli5' if data.get('mode') == 'eli5' else 'normal'

    if not question:
        return jsonify({'error': 'No question provided'}), 400

    doc = Document.query.filter_by(id=document_id, user_id=user_id).first()
    if not doc:
        return jsonify({'error': 'Document not found'}), 404

    try:
        answer = answer_question(document_id, question, history, mode=mode)
    except Exception:
        log.exception('Chat failed for document %s', document_id)
        return jsonify({'error': 'The AI service had a problem. Please try again.'}), 502

    reward = award_xp(user_id, 'chat', XP_CHAT, local_today(), count=1)

    return jsonify({
        'question': question,
        'answer': answer,
        'mode': mode,
        'xp_earned': reward['xp_earned'],
        'stats': summary_for_user(user_id, local_today()),
    })
