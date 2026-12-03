"""XP, levels and streaks.

Rules (tweak the constants below to rebalance):
  * Quiz answer correct ........ 10 XP        * Quiz/review completed ... +5 XP
  * Review answer correct ....... 8 XP        * Perfect quiz (3+ Qs) .... +10 XP
  * Chat question ............... 2 XP
Each activity type has a daily XP cap so replaying the same quiz or spamming chat
can't be used to farm XP. Activity still counts toward the streak after the cap.

A "day" is the user's local calendar day. The frontend sends its UTC offset in the
X-Tz-Offset header (minutes east of UTC, e.g. +330 for India).
"""
import math
from collections import defaultdict
from datetime import datetime, timedelta

from flask import request
from sqlalchemy import func

from models import db, UserStats, ActivityLog

XP_QUIZ_CORRECT = 10
XP_REVIEW_CORRECT = 8
XP_COMPLETE_BONUS = 5
XP_PERFECT_BONUS = 10
XP_CHAT = 2

DAILY_XP_CAP = {'quiz': 300, 'review': 300, 'chat': 20}
LEVEL_UNIT = 50          # level N starts at 50 * (N-1)^2 XP -> 0, 50, 200, 450, 800, ...
ANSWER_TYPES = ('quiz', 'review')


# ── time helpers ──────────────────────────────────────────────────────────────
def local_today():
    """Today's date in the requesting user's timezone (falls back to UTC)."""
    try:
        offset = int(request.headers.get('X-Tz-Offset', 0))
    except (TypeError, ValueError):
        offset = 0
    offset = max(-840, min(840, offset))
    return (datetime.utcnow() + timedelta(minutes=offset)).date()


# ── level maths ───────────────────────────────────────────────────────────────
def level_from_xp(xp):
    return math.isqrt(max(0, xp) // LEVEL_UNIT) + 1


def xp_floor(level):
    return LEVEL_UNIT * (level - 1) ** 2


# ── streaks ───────────────────────────────────────────────────────────────────
def effective_streak(stats, today):
    """Streak as it should be *shown*: it only counts if you were active today or yesterday."""
    if not stats.last_active_date:
        return 0
    if stats.last_active_date >= today - timedelta(days=1):
        return stats.current_streak or 0
    return 0


def _touch_streak(stats, today):
    last = stats.last_active_date
    if last and today <= last:
        return False  # already counted today (or clock/timezone went backwards)
    if last == today - timedelta(days=1):
        stats.current_streak = (stats.current_streak or 0) + 1
    else:
        stats.current_streak = 1
    stats.longest_streak = max(stats.longest_streak or 0, stats.current_streak)
    stats.last_active_date = today
    return True


# ── persistence ───────────────────────────────────────────────────────────────
def get_or_create_stats(user_id):
    stats = UserStats.query.filter_by(user_id=user_id).first()
    if not stats:
        stats = UserStats(user_id=user_id, total_xp=0, current_streak=0, longest_streak=0)
        db.session.add(stats)
        db.session.flush()
    return stats


def award_xp(user_id, activity_type, xp, today, count=1, correct=0):
    """Record activity, apply the daily cap, update XP + streak, and commit."""
    stats = get_or_create_stats(user_id)
    log = ActivityLog.query.filter_by(
        user_id=user_id, date=today, activity_type=activity_type
    ).first()
    if not log:
        log = ActivityLog(user_id=user_id, date=today, activity_type=activity_type,
                          xp=0, count=0, correct=0)
        db.session.add(log)

    granted = max(0, xp)
    cap = DAILY_XP_CAP.get(activity_type)
    if cap is not None:
        granted = max(0, min(granted, cap - (log.xp or 0)))

    level_before = level_from_xp(stats.total_xp or 0)
    streak_extended = _touch_streak(stats, today)

    stats.total_xp = (stats.total_xp or 0) + granted
    log.xp = (log.xp or 0) + granted
    log.count = (log.count or 0) + count
    log.correct = (log.correct or 0) + correct
    db.session.commit()

    return {
        'xp_earned': granted,
        'capped': granted < xp,
        'streak_extended': streak_extended,
        'leveled_up': level_from_xp(stats.total_xp) > level_before,
    }


# ── read models ───────────────────────────────────────────────────────────────
def build_summary(stats, today):
    total_xp = stats.total_xp or 0
    level = level_from_xp(total_xp)
    floor_now, floor_next = xp_floor(level), xp_floor(level + 1)
    return {
        'total_xp': total_xp,
        'level': level,
        'xp_into_level': total_xp - floor_now,
        'xp_for_level': floor_next - floor_now,
        'current_streak': effective_streak(stats, today),
        'longest_streak': stats.longest_streak or 0,
        'active_today': stats.last_active_date == today,
    }


def summary_for_user(user_id, today):
    stats = UserStats.query.filter_by(user_id=user_id).first() or UserStats(
        user_id=user_id, total_xp=0, current_streak=0, longest_streak=0)
    return build_summary(stats, today)


def build_stats_payload(user_id, today, days=30):
    summary = summary_for_user(user_id, today)

    start = today - timedelta(days=days - 1)
    logs = ActivityLog.query.filter(
        ActivityLog.user_id == user_id, ActivityLog.date >= start
    ).all()

    per_day = defaultdict(lambda: {'xp': 0, 'answered': 0, 'correct': 0, 'chat': 0})
    for log in logs:
        d = per_day[log.date]
        d['xp'] += log.xp or 0
        if log.activity_type in ANSWER_TYPES:
            d['answered'] += log.count or 0
            d['correct'] += log.correct or 0
        elif log.activity_type == 'chat':
            d['chat'] += log.count or 0

    daily = []
    for i in range(days):
        day = start + timedelta(days=i)
        d = per_day.get(day, {'xp': 0, 'answered': 0, 'correct': 0, 'chat': 0})
        daily.append({'date': day.isoformat(), **d})

    totals_row = db.session.query(
        func.coalesce(func.sum(ActivityLog.count), 0),
        func.coalesce(func.sum(ActivityLog.correct), 0),
    ).filter(ActivityLog.user_id == user_id,
             ActivityLog.activity_type.in_(ANSWER_TYPES)).one()
    chat_total = db.session.query(
        func.coalesce(func.sum(ActivityLog.count), 0)
    ).filter(ActivityLog.user_id == user_id, ActivityLog.activity_type == 'chat').scalar()
    active_days = db.session.query(
        func.count(func.distinct(ActivityLog.date))
    ).filter(ActivityLog.user_id == user_id).scalar()

    return {
        **summary,
        'daily': daily,
        'totals': {
            'answered': int(totals_row[0]),
            'correct': int(totals_row[1]),
            'chat_questions': int(chat_total or 0),
            'active_days': int(active_days or 0),
        },
    }
