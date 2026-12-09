import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { PageHead, money } from "../common";

// Guest totals include all retained booking history.
export default function GuestsPage() {
  const [guests, setGuests] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/guests")
      .then((r) => setGuests(r.guests))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guests.filter((g) => !q || `${g.name} ${g.phone}`.toLowerCase().includes(q));
  }, [guests, query]);

  return (
    <>
      <PageHead
        title="Гості"
        subtitle={`Усього гостей: ${guests.length}. Історія зберігається постійно.`}
      />
      {error && <div className="error banner">{error}</div>}
      <input
        className="search"
        placeholder="Ім'я або телефон"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="table">
        <div className="tr th guests-row">
          <span>Гість</span>
          <span>Телефон</span>
          <span>Візитів</span>
          <span>Сума замовлень</span>
          <span>Останній візит</span>
        </div>
        {loading && <div className="empty muted">Завантаження…</div>}
        {!loading && rows.length === 0 && <div className="empty muted">Гостей не знайдено</div>}
        {rows.map((g) => (
          <div key={`${g.phone}-${g.name}`} className="tr guests-row nohover">
            <span>
              <strong>{g.name}</strong>
            </span>
            <span>{g.phone || "—"}</span>
            <span>{g.visits}</span>
            <span>{money(g.total_spent)}</span>
            <span>{g.last_date}</span>
          </div>
        ))}
      </div>
    </>
  );
}
