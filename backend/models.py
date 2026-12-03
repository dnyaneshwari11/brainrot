from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

db = SQLAlchemy()

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(150), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Document(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    filename = db.Column(db.String(255), nullable=False)   # display name (file name or page/video title)
    status = db.Column(db.String(50), default='processing')
    # 'pdf' | 'docx' | 'pptx' | 'web' | 'youtube'
    source_type = db.Column(db.String(20), default='pdf')
    source_url = db.Column(db.String(2048))                 # only set for web / youtube sources
    created_at = db.Column(db.DateTime, server_default=db.func.now())

class Chunk(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey('document.id'), nullable=False)
    text = db.Column(db.Text, nullable=False)
    chunk_index = db.Column(db.Integer)

class QuizQuestion(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey('document.id'), nullable=False)
    question = db.Column(db.Text, nullable=False)
    options = db.Column(db.Text, nullable=False)
    correct = db.Column(db.String(1), nullable=False)
    explanation = db.Column(db.Text)
    created_at = db.Column(db.DateTime, server_default=db.func.now())

class ReviewCard(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    # user_id makes review cards per-user (previously every user saw every card)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    question_id = db.Column(db.Integer, db.ForeignKey('quiz_question.id'), nullable=False)
    document_id = db.Column(db.Integer, db.ForeignKey('document.id'), nullable=False)
    ease_factor = db.Column(db.Float, default=2.5)
    interval = db.Column(db.Integer, default=1)
    repetitions = db.Column(db.Integer, default=0)
    next_review = db.Column(db.DateTime, server_default=db.func.now())
    last_quality = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, server_default=db.func.now())


class UserStats(db.Model):
    """One row per user: lifetime XP and streak tracking."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), unique=True, nullable=False)
    total_xp = db.Column(db.Integer, default=0, nullable=False)
    current_streak = db.Column(db.Integer, default=0, nullable=False)
    longest_streak = db.Column(db.Integer, default=0, nullable=False)
    last_active_date = db.Column(db.Date)  # in the user's local calendar (see X-Tz-Offset)


class ActivityLog(db.Model):
    """Daily activity per user and type ('quiz' | 'review' | 'chat'). Powers the charts."""
    __table_args__ = (
        db.UniqueConstraint('user_id', 'date', 'activity_type', name='uq_activity_user_day_type'),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
    date = db.Column(db.Date, nullable=False)
    activity_type = db.Column(db.String(20), nullable=False)
    xp = db.Column(db.Integer, default=0, nullable=False)
    count = db.Column(db.Integer, default=0, nullable=False)    # questions answered / messages sent
    correct = db.Column(db.Integer, default=0, nullable=False)  # correct answers (quiz/review only)
