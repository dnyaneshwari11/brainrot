from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from services.gamification import local_today, build_stats_payload

stats_bp = Blueprint('stats', __name__)


@stats_bp.route('/api/stats', methods=['GET'])
@jwt_required()
def get_progress_stats():
    """XP, level, streak and the last 30 days of activity for the progress dashboard."""
    user_id = int(get_jwt_identity())
    return jsonify(build_stats_payload(user_id, local_today(), days=30))
