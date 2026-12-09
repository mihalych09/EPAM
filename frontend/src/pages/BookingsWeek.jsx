import { useEffect, useState } from "react";
import { api } from "../api";
import { Badge, PageHead, addDays, dayLabel } from "../common";

// «Бронювання»: огляд тижня, 7 днів починаючи з обраної дати.
export default function BookingsWeek({ date, onDate, onOpen }) {
  const [days, setDays] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const list = Array.from({ length: 7 }, (_, i) => addDays(date, i));
    Promise.all(list.map((d) => api(`/bookings?date=${d}`).then((r) => ({ date: d, ...r }))))
      .then((r) => !cancelled && (setDays(r), setError("")))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [date]);

  return (
    <>
      <PageHead title="Бронювання" subtitle="Огляд тижня: натисніть на день або на бронювання, щоб відкрити його.">
        <button className="btn" onClick={() => onDate(addDays(date, -7))}>
          ← Тиждень
        </button>
        <input type="date" value={date} onChange={(e) => onDate(e.target.value)} />
        <button className="btn" onClick={() => onDate(addDays(date, 7))}>
          Тиждень →
        </button>
      </PageHead>

      {error && <div className="error banner">{error}</div>}

      <div className="week-grid">
        {days.map((d) => (
          <div key={d.date} className="day-card">
            <button className="day-head" onClick={() => onOpen(d.date, null)}>
              <strong>{dayLabel(d.date)}</strong>
              <span className="muted small">
                {d.stats.bookings} бронювань · {d.stats.guests} гостей
              </span>
            </button>
            {d.bookings.length === 0 && <div className="muted small pad">Вільний день</div>}
            {d.bookings.slice(0, 5).map((b) => (
              <button key={b.id} className="mini-row" onClick={() => onOpen(d.date, b.id)}>
                <span>
                  {b.time} · {b.organizer}
                </span>
                <Badge status={b.status} />
              </button>
            ))}
            {d.bookings.length > 5 && (
              <button className="mini-row muted" onClick={() => onOpen(d.date, null)}>
                ще {d.bookings.length - 5}…
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
