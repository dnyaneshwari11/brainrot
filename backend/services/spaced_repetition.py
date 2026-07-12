from datetime import datetime, timedelta


def sm2(ease_factor, interval, repetitions, quality):
    """
    SM-2 Algorithm
    quality: 0-5
      5 = perfect response
      4 = correct after hesitation
      3 = correct with difficulty
      2 = incorrect but easy to recall
      1 = incorrect, hard
      0 = complete blackout
    """
    if quality >= 3:
        if repetitions == 0:
            interval = 1
        elif repetitions == 1:
            interval = 6
        else:
            interval = round(interval * ease_factor)
        repetitions += 1
    else:
        repetitions = 0
        interval = 1

    ease_factor = ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    if ease_factor < 1.3:
        ease_factor = 1.3

    next_review = datetime.utcnow() + timedelta(days=interval)

    return {
        'ease_factor': round(ease_factor, 2),
        'interval': interval,
        'repetitions': repetitions,
        'next_review': next_review
    }


def quality_from_correct(was_correct):
    """Convert simple correct/incorrect to SM-2 quality score."""
    return 4 if was_correct else 1