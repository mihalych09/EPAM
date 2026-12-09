import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { menuCategoryLabel, money, today } from "../common";
import { menuImageFor } from "../menuImages";

export default function GuestMenuPage({ email, onLogout }) {
  const [dishes, setDishes] = useState([]);
  const [selection, setSelection] = useState({});
  const [booking, setBooking] = useState({
    organizer: "",
    phone: "",
    date: today(),
    time: "19:00",
    guests: 2,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/menu");
      setDishes(result.dishes || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => {
    const categories = new Map();
    dishes.forEach((dish) => {
      categories.set(dish.category, [...(categories.get(dish.category) || []), dish]);
    });
    return [...categories.entries()];
  }, [dishes]);

  const selectedDishes = useMemo(
    () => dishes.filter((dish) => selection[dish.id]).map((dish) => ({ ...dish, qty: selection[dish.id] })),
    [dishes, selection]
  );
  const preorderTotal = selectedDishes.reduce((total, dish) => total + dish.price * dish.qty, 0);

  function changeQuantity(dishId, delta) {
    setSelection((current) => {
      const quantity = (current[dishId] || 0) + delta;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[dishId];
        return next;
      }
      return { ...current, [dishId]: Math.min(quantity, 20) };
    });
    setSubmitted(null);
  }

  function setBookingField(field) {
    return (event) => {
      setBooking((current) => ({ ...current, [field]: event.target.value }));
      setSubmitted(null);
    };
  }

  async function submitBooking(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setSubmitted(null);
    try {
      const result = await api("/bookings", {
        method: "POST",
        body: {
          ...booking,
          guests: Number(booking.guests),
          items: selectedDishes.map(({ id, qty }) => ({ dish_id: id, qty })),
        },
      });
      setSubmitted(result);
      setSelection({});
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="guest-menu">
      <header className="page-head guest-menu-head">
        <div>
          <div className="logo">VERDE</div>
          <div className="muted small">РЕСТОРАН · КИЇВ</div>
          <h1>Меню</h1>
          <p className="muted">Вітаємо{email ? `, ${email}` : ""}. Оберіть щось смачне.</p>
        </div>
        <button className="btn" onClick={onLogout}>
          Вийти
        </button>
      </header>

      {error && (
        <div className="error banner">
          {error}
          <button className="btn" onClick={load}>Спробувати ще раз</button>
        </div>
      )}

      {loading && <div className="muted">Завантажуємо меню…</div>}
      {!loading && !error && dishes.length === 0 && (
        <div className="empty muted">Наразі немає доступних страв.</div>
      )}

      {!loading &&
        groups.map(([category, items]) => (
          <section key={category} className="guest-menu-group">
            <h2>{menuCategoryLabel(category)}</h2>
            <div className="guest-dishes">
              {items.map((dish) => (
                <article key={dish.id} className="guest-dish">
                  <img src={menuImageFor(dish.id)} alt={dish.name} loading="lazy" />
                  <div className="guest-dish-info">
                    <div>
                      <h3>{dish.name}</h3>
                      <span className="guest-dish-price">{money(dish.price)}</span>
                    </div>
                    <div className="qty">
                      {selection[dish.id] > 0 && (
                        <>
                          <button
                            type="button"
                            className="qty-btn"
                            aria-label={`Прибрати одну порцію: ${dish.name}`}
                            onClick={() => changeQuantity(dish.id, -1)}
                          >
                            −
                          </button>
                          <span>{selection[dish.id]}</span>
                        </>
                      )}
                      <button
                        type="button"
                        className="qty-btn"
                        aria-label={`Додати порцію: ${dish.name}`}
                        disabled={selection[dish.id] >= 20}
                        onClick={() => changeQuantity(dish.id, 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}

      <section className="guest-booking card">
        <h2>Забронювати столик</h2>
        <p className="muted">Заповніть дані, щоб надіслати запит адміністратору. Столик підтвердить ресторан.</p>

        {error && <div className="error banner">{error}</div>}
        {submitted && (
          <div className="booking-success">
            Запит на бронювання #{submitted.id} надіслано. Адміністратор підтвердить його після перевірки.
          </div>
        )}

        <form onSubmit={submitBooking}>
          <div className="grid2">
            <div>
              <label htmlFor="booking-name">Ваше ім'я</label>
              <input id="booking-name" value={booking.organizer} onChange={setBookingField("organizer")} maxLength={50} required />
            </div>
            <div>
              <label htmlFor="booking-phone">Номер телефону</label>
              <input id="booking-phone" type="tel" value={booking.phone} onChange={setBookingField("phone")} maxLength={30} required />
            </div>
            <div>
              <label htmlFor="booking-date">Дата</label>
              <input id="booking-date" type="date" min={today()} value={booking.date} onChange={setBookingField("date")} required />
            </div>
            <div>
              <label htmlFor="booking-time">Час</label>
              <input id="booking-time" type="time" value={booking.time} onChange={setBookingField("time")} required />
            </div>
            <div>
              <label htmlFor="booking-guests">Кількість гостей</label>
              <input id="booking-guests" type="number" min="1" max="30" value={booking.guests} onChange={setBookingField("guests")} required />
            </div>
          </div>

          <div className="guest-preorder">
            <div className="section-title">
              <span>Попереднє замовлення</span>
              <span className="muted small">Необов'язково</span>
            </div>
            {selectedDishes.length === 0 ? (
              <div className="muted small">Додайте страви кнопкою «+» у меню вище.</div>
            ) : (
              <>
                {selectedDishes.map((dish) => (
                  <div key={dish.id} className="line">
                    <span>{dish.name} × {dish.qty}</span>
                    <span>{money(dish.price * dish.qty)}</span>
                  </div>
                ))}
                <div className="line guest-preorder-total">
                  <strong>Разом за передзамовлення</strong>
                  <strong>{money(preorderTotal)}</strong>
                </div>
              </>
            )}
          </div>
          <button className="btn primary" disabled={submitting || loading}>
            {submitting ? "Надсилаємо…" : "Надіслати запит на бронювання"}
          </button>
        </form>
      </section>
    </main>
  );
}
