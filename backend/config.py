import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()

_DEFAULT_SECRET = 'brainrot-super-secret-key-2026'
IS_PRODUCTION = os.getenv('APP_ENV', 'development').lower() == 'production'
_jwt_secret = os.getenv('JWT_SECRET_KEY', _DEFAULT_SECRET)

# The fallback secret is public (it's in the repo), so never allow it on a real server.
if IS_PRODUCTION and (_jwt_secret == _DEFAULT_SECRET or len(_jwt_secret) < 32):
    raise RuntimeError(
        'JWT_SECRET_KEY must be set to a long random value (32+ characters) when '
        'APP_ENV=production. Generate one with:  openssl rand -hex 32'
    )


class Config:
    # Everything below can be overridden with environment variables, which is how
    # the Docker deployment points the app at its persistent /data volume.
    SQLALCHEMY_DATABASE_URI = os.getenv('DATABASE_URL', 'sqlite:///brainrot.db')
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    GROQ_API_KEY = os.getenv('GROQ_API_KEY')
    UPLOAD_FOLDER = os.getenv('UPLOAD_FOLDER', 'uploads')
    MAX_CONTENT_LENGTH = 25 * 1024 * 1024  # reject uploads over 25 MB
    JWT_SECRET_KEY = _jwt_secret
    # Logins expire after this many days (the frontend logs you out automatically).
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(days=int(os.getenv('JWT_EXPIRES_DAYS', '30')))
