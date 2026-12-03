import json
import logging
from datetime import datetime
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import db, Document, QuizQuestion, ReviewCard
from services.quiz_gen import generate_quiz
from services.spaced_repetition import sm2, quality_from_correct
from services.gamification import (
    award_xp, local_today, summary_for_user,
    XP_QUIZ_CORRECT, XP_REVIEW_CORRECT, XP_COMPLETE_BONUS, XP_PERFECT_BONUS,
)

quiz_bp = Blueprint('quiz', __name__)
log = logging.getLogger(__name__)


@quiz_bp.route('/api/quiz/<int:document_id>/generate', methods=['POST'])
@jwt_required()
def generate(document_id):
    user_id = int(get_jwt_identity())
    doc = Document.query.filter_by(id=document_id, user_id=user_id).first()
    if not doc:
        return jsonify({'error': 'Document not found'}), 404
    if doc.status != 'ready':
        return jsonify({'error': 'Document not ready'}), 400

    try:
        questions = generate_quiz(document_id)

        saved_questions = []
        for q in questions:
            existing = QuizQuestion.query.filter_by(
                document_id=document_id,
                question=q['question']
            ).first()

            if not existing:
                qq = QuizQuestion(
                    document_id=document_id,
                    question=q['question'],
                    options=json.dumps(q['options']),
                    correct=q['correct'],
                    explanation=q.get('explanation', '')
                )
                db.session.add(qq)
                db.session.flush()
                q['id'] = qq.id
            else:
                q['id'] = existing.id

            saved_questions.append(q)

        db.session.commit()
        return jsonify({'questions': saved_questions, 'document_id': document_id})

    except Exception as e:
        db.session.rollback()
        log.exception('Quiz generation failed for document %s', document_id)
        return jsonify({'error': f'Quiz generation failed: {e}'}), 500


@quiz_bp.route('/api/quiz/submit', methods=['POST'])
@jwt_required()
def submit_results():
    """
    Body: {
      "mode": "quiz" | "review",
      "results": [{"question_id": 1, "selected": "B"}, ...]
    }
    Correctness is decided here on the server (the client only says which option was
    picked), so XP can't be inflated by editing the request.
    """
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    mode = 'review' if data.get('mode') == 'review' else 'quiz'
    results = data.get('results', [])

    answered = 0
    correct_count = 0

    for result in results:
        question_id = result.get('question_id')
        selected = str(result.get('selected') or '').strip().upper()[:1]
        if not question_id or not selected:
            continue

        question = QuizQuestion.query.get(question_id)
        if not question:
            continue
        doc = Document.query.filter_by(id=question.document_id, user_id=user_id).first()
        if not doc:
            continue  # question belongs to someone else

        was_correct = selected == question.correct
        answered += 1
        correct_count += 1 if was_correct else 0

        quality = quality_from_correct(was_correct)
        card = ReviewCard.query.filter_by(question_id=question_id, user_id=user_id).first()

        if card:
            updated = sm2(card.ease_factor, card.interval, card.repetitions, quality)
            card.ease_factor = updated['ease_factor']
            card.interval = updated['interval']
            card.repetitions = updated['repetitions']
            card.next_review = updated['next_review']
            card.last_quality = quality
        else:
             db.session.add(ReviewCard(
                user_id=user_id,
                question_id=question_id,
                document_id=question.document_id,
                ease_factor=2.5,
                interval=1,
                repetitions=0,
                last_quality=quality
          ))

    db.session.commit()

    reward = {'xp_earned': 0, 'capped': False, 'streak_extended': False, 'leveled_up': False}
    if answered:
        per_correct = XP_REVIEW_CORRECT if mode == 'review' else XP_QUIZ_CORRECT
        xp = correct_count * per_correct + XP_COMPLETE_BONUS
        if answered >= 3 and correct_count == answered:
            xp += XP_PERFECT_BONUS
        reward = award_xp(user_id, mode, xp, local_today(),
                          count=answered, correct=correct_count)

    return jsonify({
        'message': 'Results saved',
        'answered': answered,
        'correct': correct_count,
        **reward,
        'stats': summary_for_user(user_id, local_today()),
    })


@quiz_bp.route('/api/review/due', methods=['GET'])
@jwt_required()
def get_due_cards():
    user_id = int(get_jwt_identity())
    now = datetime.utcnow()
    due_cards = ReviewCard.query.filter(
        ReviewCard.user_id == user_id,
        ReviewCard.next_review <= now
    ).all()

    result = []
    for card in due_cards:
        q = QuizQuestion.query.get(card.question_id)
        if q:
            result.append({
                'card_id': card.id,
                'question_id': q.id,
                'document_id': q.document_id,
                'question': q.question,
                'options': json.loads(q.options),
                'correct': q.correct,
                'explanation': q.explanation,
                'interval': card.interval,
                'repetitions': card.repetitions,
                'ease_factor': card.ease_factor
            })

    return jsonify({'due_cards': result, 'count': len(result)})


@quiz_bp.route('/api/review/stats', methods=['GET'])
@jwt_required()
def get_stats():
    user_id = int(get_jwt_identity())
    mine = ReviewCard.query.filter(ReviewCard.user_id == user_id)
    total = mine.count()
    now = datetime.utcnow()
    due = mine.filter(ReviewCard.next_review <= now).count()
    mastered = mine.filter(ReviewCard.repetitions >= 3).count()

    return jsonify({
        'total_cards': total,
        'due_today': due,
        'mastered': mastered,
        'learning': total - mastered
    })
