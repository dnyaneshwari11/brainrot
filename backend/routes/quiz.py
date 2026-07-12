import json
from datetime import datetime
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import db, Document, QuizQuestion, ReviewCard
from services.quiz_gen import generate_quiz
from services.spaced_repetition import sm2, quality_from_correct

quiz_bp = Blueprint('quiz', __name__)


@quiz_bp.route('/api/quiz/<int:document_id>/generate', methods=['POST'])
@jwt_required()
def generate(document_id):
    doc = Document.query.get(document_id)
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
        return jsonify({'error': str(e)}), 500


@quiz_bp.route('/api/quiz/submit', methods=['POST'])
@jwt_required()
def submit_results():
    data = request.get_json()
    results = data.get('results', [])

    for result in results:
        question_id = result.get('question_id')
        was_correct = result.get('was_correct')
        document_id = result.get('document_id')

        if not question_id:
            continue

        quality = quality_from_correct(was_correct)
        card = ReviewCard.query.filter_by(question_id=question_id).first()

        if card:
            updated = sm2(card.ease_factor, card.interval, card.repetitions, quality)
            card.ease_factor = updated['ease_factor']
            card.interval = updated['interval']
            card.repetitions = updated['repetitions']
            card.next_review = updated['next_review']
            card.last_quality = quality
        else:
            updated = sm2(2.5, 1, 0, quality)
            card = ReviewCard(
                question_id=question_id,
                document_id=document_id,
                ease_factor=updated['ease_factor'],
                interval=updated['interval'],
                repetitions=updated['repetitions'],
                next_review=updated['next_review'],
                last_quality=quality
            )
            db.session.add(card)

    db.session.commit()
    return jsonify({'message': 'Results saved'})


@quiz_bp.route('/api/review/due', methods=['GET'])
@jwt_required()
def get_due_cards():
    now = datetime.utcnow()
    due_cards = ReviewCard.query.filter(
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
    total = ReviewCard.query.count()
    now = datetime.utcnow()
    due = ReviewCard.query.filter(ReviewCard.next_review <= now).count()
    mastered = ReviewCard.query.filter(ReviewCard.repetitions >= 3).count()

    return jsonify({
        'total_cards': total,
        'due_today': due,
        'mastered': mastered,
        'learning': total - mastered
    })