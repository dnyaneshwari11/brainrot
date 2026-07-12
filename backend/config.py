import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    SQLALCHEMY_DATABASE_URI = 'sqlite:///brainrot.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    GROQ_API_KEY = os.getenv('GROQ_API_KEY')
    UPLOAD_FOLDER = 'uploads'
    JWT_SECRET_KEY = os.getenv('JWT_SECRET_KEY', 'brainrot-super-secret-key-2026')
    JWT_ACCESS_TOKEN_EXPIRES = False  # tokens don't expire for now