import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Badge, menuCategoryLabel, money, today } from "../common";
import { menuImageFor } from "../menuImages";
import OrderEditor from "../OrderEditor";

const trackedBookingsKey = (email) => `guestBookings:${(email || "guest").toLowerCase()}`;

export default function GuestMenuPage({ email, onLogout }) {
  const [dishes, setDishes] = useState([]);
  const [selection, setSelection] = useState({});
  const [activeTab, setActiveTab] = useState("menu");
  const [trackedBookings, setTrackedBookings] = useState([]);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [statusError, setStatusError] = useState("");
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
  const trackedBookingsRef = useRef(trackedBookings);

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

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(trackedBookingsKey(email));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!Array.isArray(parsed) || parsed.some((item) => typeof item.id !== "string")) {
          throw new Error("Invalid saved booking list");
        }
        setTrackedBookings(parsed);
      }
    } catch {
      setStatusError("Не вдалося відновити список ваших бронювань. Нові запити можна створювати як зазвичай.");
    } finally {
      setBookingsLoaded(true);
    }
  }, [email]);

  useEffect(() => {
    if (!bookingsLoaded) return;
    trackedBookingsRef.current = trackedBookings;
    try {
      const savedBookings = trackedBookings.map(({ summary, ...item }) => item);
      sessionStorage.setItem(trackedBookingsKey(email), JSON.stringify(savedBookings));
    } catch {
      setStatusError("Не вдалося зберегти список бронювань у цьому браузері.");
    }
  }, [bookingsLoaded, email, trackedBookings]);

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
  const waitingCount = trackedBookings.filter((item) => item.status === "NEW").length;

  const refreshBookings = useCallback(async () => {
    const currentBookings = trackedBookingsRef.current;
    if (!currentBookings.length) return;
    const results = await Promise.allSettled(
      currentBookings.map((item) => api(`/bookings/${item.id}/summary`))
    );
    setTrackedBookings((current) =>
      current.map((item, index) => {
        const result = results[index];
        if (result.status === "rejected") {
          const error = result.reason;
          const statusError = error.status === 403
            ? "Це бронювання недоступне для поточного облікового запису."
            : error.status === 404
              ? "Бронювання не знайдено. Перевірте його номер або зверніться до ресторану."
              : error.message || "Не вдалося перевірити статус бронювання.";
          return { ...item, statusError };
        }
        return {
          ...item,
          ...result.value.booking,
          summary: result.value,
          total_items: result.value.total_items,
          total_amount: result.value.total_amount,
          statusError: "",
        };
      })
    );
  }, []);

  useEffect(() => {
    if (!bookingsLoaded || !trackedBookings.length) return undefined;
    refreshBookings();
    const timer = window.setInterval(refreshBookings, 15000);
    return () => window.clearInterval(timer);
  }, [bookingsLoaded, refreshBookings, trackedBookings.length]);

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
      setTrackedBookings((current) => [
        {
          id: result.id,
          status: result.status,
          date: booking.date,
          time: booking.time,
          guests: Number(booking.guests),
          total_items: selectedDishes.reduce((total, dish) => total + dish.qty, 0),
          total_amount: preorderTotal,
        },
        ...current.filter((item) => item.id !== result.id),
      ].slice(0, 5));
      setSelection({});
      setActiveTab("booking");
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

      <nav className="guest-tabs" aria-label="Розділи">
        <button
          type="button"
          className={activeTab === "menu" ? "guest-tab active" : "guest-tab"}
          aria-current={activeTab === "menu" ? "page" : undefined}
          onClick={() => setActiveTab("menu")}
        >
          <span aria-hidden="true">🍽</span> Меню
        </button>
        <button
          type="button"
          className={activeTab === "booking" ? "guest-tab active" : "guest-tab"}
          aria-current={activeTab === "booking" ? "page" : undefined}
          onClick={() => setActiveTab("booking")}
        >
          <span aria-hidden="true">▣</span> Бронювання
          {waitingCount > 0 && <span className="guest-tab-count">{waitingCount}</span>}
        </button>
      </nav>

      {error && (
        <div className="error banner">
          {error}
          <button className="btn" onClick={load}>Спробувати ще раз</button>
        </div>
      )}

      {activeTab === "menu" && (
        <section className="guest-tab-panel" aria-label="Меню ресторану">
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
          {selectedDishes.length > 0 && (
            <div className="guest-cart">
              <div>
                <strong>Передзамовлення</strong>
                <div className="muted small">
                  {selectedDishes.reduce((total, dish) => total + dish.qty, 0)} страв · {money(preorderTotal)}
                </div>
              </div>
              <button type="button" className="btn primary" onClick={() => setActiveTab("booking")}>
                Перейти до бронювання
              </button>
            </div>
          )}
        </section>
      )}

      {activeTab === "booking" && (
        <section className="guest-tab-panel">
          <section className="guest-booking card">
            <h2>Забронювати столик</h2>
            <p className="muted">Надішліть запит — ресторан підтвердить бронювання та призначить столик.</p>

            {error && <div className="error banner">{error}</div>}
            {submitted && (
              <div className="booking-success">
                Запит #{submitted.id} надіслано. Статус можна відстежувати нижче.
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
                  <div className="muted small">Страви не додано. Їх можна обрати в розділі «Меню».</div>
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

          <section className="guest-status-panel">
            <div className="guest-status-heading">
              <div>
                <h2>Відповідь ресторану</h2>
                <p className="muted">Оновлюємо статус автоматично кожні 15 секунд.</p>
              </div>
              {trackedBookings.length > 0 && (
                <button type="button" className="btn" onClick={refreshBookings}>Оновити</button>
              )}
            </div>
            {statusError && <div className="error banner">{statusError}</div>}
            {trackedBookings.length === 0 ? (
              <div className="guest-status-empty">
                <span className="guest-status-icon" aria-hidden="true">◷</span>
                <strong>Поки немає активних запитів</strong>
                <span className="muted">Після надсилання бронювання відповідь ресторану з'явиться тут.</span>
              </div>
            ) : (
              <div className="guest-status-list">
                {trackedBookings.map((item) => (
                  <article className="guest-status-card" key={item.id}>
                    <div className="guest-status-card-head">
                      <div>
                        <strong>Бронювання #{item.id}</strong>
                        <div className="muted small">{item.date} · {item.time} · {item.guests} гостей</div>
                      </div>
                      <Badge status={item.status} />
                    </div>
                    <div className="guest-status-card-foot">
                      <span className="muted small">
                        {item.total_items ? `${item.total_items} страв · ${money(item.total_amount)}` : "Без передзамовлення"}
                      </span>
                      {item.statusError ? (
                        <span className="guest-status-error">{item.statusError}</span>
                      ) : item.status === "NEW" ? (
                        <span className="guest-waiting">Очікуємо на підтвердження</span>
                      ) : null}
                      {item.status === "CONFIRMED" && (
                        <span className="guest-confirmed">
                          {item.hall ? `Зал ${item.hall} · столик${item.tables?.length === 1 ? ` ${item.tables[0]}` : `и ${item.tables?.join(", ")}`}` : "Бронювання підтверджено"}
                        </span>
                      )}
                      {item.status === "CANCELLED" && <span className="muted small">Бронювання скасовано</span>}
                    </div>
                    {item.summary && ["NEW", "CONFIRMED"].includes(item.status) && (
                      <div className="guest-order-editor">
                        <div className="section-title">
                          <span>Ваше замовлення</span>
                        </div>
                        <OrderEditor
                          summary={item.summary}
                          onChanged={refreshBookings}
                          allowParticipantRemoval={false}
                        />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </section>
      )}
    </main>
  );
}
