import { ArrowLeft, Flame, Star, Trophy, Target, MessageCircle, Zap, CalendarCheck } from 'lucide-react';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// Parse 'YYYY-MM-DD' as a local date (avoids the UTC off-by-one you get from new Date('2026-03-01'))
const parseDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const shortDate = (iso) =>
  parseDay(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// ── Bar chart: XP per day ──────────────────────────────────────────────────────
function XpBarChart({ daily }) {
  const W = 600, H = 170, padL = 34, padR = 8, padT = 12, padB = 24;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const max = Math.max(10, ...daily.map(d => d.xp));
  const niceMax = Math.ceil(max / 10) * 10;
  const slot = innerW / daily.length;
  const barW = Math.max(3, slot * 0.62);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="XP earned per day, last 30 days">
      {[0, 0.5, 1].map(t => {
        const y = padT + innerH - innerH * t;
        return (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} className="chart-grid" />
            <text x={padL - 6} y={y + 3} textAnchor="end" className="chart-axis">{Math.round(niceMax * t)}</text>
          </g>
        );
      })}
      {daily.map((d, i) => {
        const h = (d.xp / niceMax) * innerH;
        const x = padL + slot * i + (slot - barW) / 2;
        const isToday = i === daily.length - 1;
        return (
          <g key={d.date}>
            <rect
              x={x} y={padT + innerH - Math.max(h, d.xp > 0 ? 2 : 0)} width={barW}
              height={Math.max(h, d.xp > 0 ? 2 : 0)} rx="2"
              className={`chart-bar ${isToday ? 'today' : ''}`}
            >
              <title>{`${shortDate(d.date)}: ${d.xp} XP`}</title>
            </rect>
            {/* wide invisible hit area so thin bars still show their tooltip */}
            <rect x={padL + slot * i} y={padT} width={slot} height={innerH} fill="transparent">
              <title>{`${shortDate(d.date)}: ${d.xp} XP`}</title>
            </rect>
          </g>
        );
      })}
      {[0, 10, 20, daily.length - 1].map(i => (
        <text key={i} x={padL + slot * i + slot / 2} y={H - 6} textAnchor="middle" className="chart-axis">
          {shortDate(daily[i].date)}
        </text>
      ))}
    </svg>
  );
}

// ── Line chart: quiz accuracy per day ───────────────────────────────────────────
function AccuracyChart({ daily }) {
  const W = 600, H = 170, padL = 34, padR = 12, padT = 12, padB = 24;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const step = innerW / (daily.length - 1);

  const points = daily
    .map((d, i) => d.answered > 0
      ? { i, date: d.date, pct: Math.round((d.correct / d.answered) * 100), answered: d.answered }
      : null)
    .filter(Boolean)
    .map(p => ({ ...p, x: padL + step * p.i, y: padT + innerH - (p.pct / 100) * innerH }));

  if (points.length === 0) {
    return <div className="chart-empty">Take a quiz and your accuracy trend will show up here.</div>;
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Quiz accuracy per day, last 30 days">
      {[0, 50, 100].map(v => {
        const y = padT + innerH - (v / 100) * innerH;
        return (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} className="chart-grid" />
            <text x={padL - 6} y={y + 3} textAnchor="end" className="chart-axis">{v}%</text>
          </g>
        );
      })}
      {points.length > 1 && (
        <polyline fill="none" className="chart-line" points={points.map(p => `${p.x},${p.y}`).join(' ')} />
      )}
      {points.map(p => (
        <circle key={p.date} cx={p.x} cy={p.y} r="4" className="chart-dot">
          <title>{`${shortDate(p.date)}: ${p.pct}% (${p.answered} answered)`}</title>
        </circle>
      ))}
      {[0, 10, 20, daily.length - 1].map(i => (
        <text key={i} x={padL + step * i} y={H - 6}
          textAnchor={i === 0 ? 'start' : i === daily.length - 1 ? 'end' : 'middle'} className="chart-axis">
          {shortDate(daily[i].date)}
        </text>
      ))}
    </svg>
  );
}

// ── Last 7 days strip ───────────────────────────────────────────────────────────
function WeekStrip({ daily }) {
  const week = daily.slice(-7);
  return (
    <div className="week-strip">
      {week.map((d, i) => {
        const active = d.xp > 0 || d.answered > 0 || d.chat > 0;
        const isToday = i === week.length - 1;
        return (
          <div key={d.date} className="week-day" title={`${shortDate(d.date)}: ${d.xp} XP`}>
            <div className={`week-dot ${active ? 'active' : ''} ${isToday ? 'today' : ''}`}>
              {active && <Flame size={14} strokeWidth={2.2} />}
            </div>
            <span>{DAY_LETTERS[parseDay(d.date).getDay()]}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function ProgressView({ stats, onBack, onStartReview }) {
  if (!stats) {
    return (
      <div className="progress-page">
        <div className="generating"><div className="spinner" /><h3>Loading your progress...</h3></div>
      </div>
    );
  }

  const pct = Math.min(100, Math.round((stats.xp_into_level / stats.xp_for_level) * 100));
  const accuracy = stats.totals.answered > 0
    ? Math.round((stats.totals.correct / stats.totals.answered) * 100)
    : null;
  const nothingYet = stats.total_xp === 0;

  return (
    <div className="progress-page">
      <div className="review-header">
        <div>
          <h2>Your Progress</h2>
          <p>Streaks, XP and how you're improving</p>
        </div>
        <button className="back-btn" onClick={onBack}>
          <ArrowLeft size={14} style={{ marginRight: 5 }} />Back
        </button>
      </div>

      {/* streak + level */}
      <div className="progress-hero">
        <div className="streak-card">
          <div className={`streak-flame ${stats.current_streak > 0 ? 'lit' : ''}`}>
            <Flame size={34} strokeWidth={2} />
          </div>
          <div>
            <div className="streak-num">{stats.current_streak}<span> day{stats.current_streak === 1 ? '' : 's'}</span></div>
            <div className="streak-label">
              {stats.active_today
                ? "You've studied today. Streak safe!"
                : stats.current_streak > 0
                  ? 'Study today to keep your streak alive'
                  : 'Study today to start a streak'}
            </div>
          </div>
        </div>

        <div className="level-card">
          <div className="level-top">
            <span className="level-badge"><Star size={13} strokeWidth={2.4} /> Level {stats.level}</span>
            <span className="level-xp">{stats.xp_into_level} / {stats.xp_for_level} XP</span>
          </div>
          <div className="xp-bar"><div className="xp-bar-fill" style={{ width: `${pct}%` }} /></div>
          <div className="level-hint">{stats.xp_for_level - stats.xp_into_level} XP to level {stats.level + 1}</div>
        </div>
      </div>

      <WeekStrip daily={stats.daily} />

      <div className="stats-grid four">
        <div className="stat-card highlight">
          <div className="stat-card-num">{stats.total_xp}</div>
          <div className="stat-card-label">Total XP</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-num">{stats.longest_streak}</div>
          <div className="stat-card-label">Best streak</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-num">{accuracy === null ? '–' : `${accuracy}%`}</div>
          <div className="stat-card-label">Accuracy</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-num">{stats.totals.active_days}</div>
          <div className="stat-card-label">Days studied</div>
        </div>
      </div>

      {nothingYet ? (
        <div className="no-due">
          <div className="no-due-icon"><Trophy size={44} color="#111" strokeWidth={1.5} /></div>
          <h3>Nothing here yet</h3>
          <p>Take a quiz or ask a question to earn your first XP and start a streak.</p>
        </div>
      ) : (
        <>
          <div className="chart-card">
            <div className="chart-title"><Zap size={14} /> XP earned · last 30 days</div>
            <XpBarChart daily={stats.daily} />
          </div>
          <div className="chart-card">
            <div className="chart-title"><Target size={14} /> Quiz accuracy · last 30 days</div>
            <AccuracyChart daily={stats.daily} />
          </div>
        </>
      )}

      <div className="xp-rules">
        <div className="xp-rules-title"><CalendarCheck size={14} /> How to earn XP</div>
        <ul>
          <li><Zap size={12} /> Quiz: <strong>10 XP</strong> per correct answer, +5 for finishing, +10 for a perfect score</li>
          <li><Target size={12} /> Review: <strong>8 XP</strong> per correct card, +5 for finishing</li>
          <li><MessageCircle size={12} /> Chat: <strong>2 XP</strong> per question (up to 20 XP a day)</li>
        </ul>
        {onStartReview && <button className="btn-ghost-dark" onClick={onStartReview}>Go to reviews</button>}
      </div>
    </div>
  );
}
