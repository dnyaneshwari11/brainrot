import os
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from sqlalchemy import inspect, text
from config import Config, IS_PRODUCTION
from models import db


def run_migrations():
    """
    db.create_all() creates new tables but never alters existing ones, so add the
    columns introduced after the first version when upgrading an existing brainrot.db.
    Safe to run on every start.
    """
    inspector = inspect(db.engine)

    def add_column(table, column, ddl):
        existing = [c['name'] for c in inspector.get_columns(table)]
        if column not in existing:
            db.session.execute(text(f'ALTER TABLE {table} ADD COLUMN {column} {ddl}'))

    add_column('document', 'source_type', "VARCHAR(20) DEFAULT 'pdf'")
    add_column('document', 'source_url', 'VARCHAR(2048)')
    add_column('review_card', 'user_id', 'INTEGER')

    # Cards created before per-user review belong to the owner of their document.
    db.session.execute(text(
        'UPDATE review_card SET user_id = '
        '(SELECT user_id FROM document WHERE document.id = review_card.document_id) '
        'WHERE user_id IS NULL'
    ))
    db.session.commit()


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    # CORS_ORIGINS: comma-separated list of allowed sites ('*' = any, fine for local dev).
    origins = [o.strip() for o in os.getenv('CORS_ORIGINS', '*').split(',') if o.strip()]
    CORS(app, origins=origins)
    db.init_app(app)
    jwt = JWTManager(app)

    # A token that can't be verified (for example one signed with an old secret key, which
    # happens when JWT_SECRET_KEY changes) used to return 422. Return 401 instead, which the
    # frontend understands as "log in again".
    @jwt.invalid_token_loader
    def invalid_token(_reason):
        return jsonify({'error': 'Your login is no longer valid. Please log in again.'}), 401

    with app.app_context():
        db.create_all()
        run_migrations()

    from routes.auth import auth_bp
    from routes.documents import documents_bp
    from routes.chat import chat_bp
    from routes.quiz import quiz_bp
    from routes.stats import stats_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(documents_bp)
    app.register_blueprint(chat_bp)
    app.register_blueprint(quiz_bp)
    app.register_blueprint(stats_bp)

    @app.errorhandler(413)
    def too_large(_):
        return jsonify({'error': 'That file is too large (25 MB max).'}), 413

    return app

app = create_app()

@app.route('/api/health')
def health():
    return {'status': 'ok', 'app': 'brainrot'}

if __name__ == '__main__':
    app.run(debug=not IS_PRODUCTION, port=5000)
