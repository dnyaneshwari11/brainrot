from flask import Flask
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from config import Config
from models import db

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    CORS(app)
    db.init_app(app)
    JWTManager(app)

    with app.app_context():
        db.create_all()

    from routes.auth import auth_bp
    from routes.documents import documents_bp
    from routes.chat import chat_bp
    from routes.quiz import quiz_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(documents_bp)
    app.register_blueprint(chat_bp)
    app.register_blueprint(quiz_bp)

    return app

app = create_app()

@app.route('/api/health')
def health():
    return {'status': 'ok', 'app': 'brainrot'}

if __name__ == '__main__':
    app.run(debug=True, port=5000)