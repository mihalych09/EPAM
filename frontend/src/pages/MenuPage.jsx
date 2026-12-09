import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { PageHead, menuCategoryLabel, money } from "../common";
import { menuImageFor } from "../menuImages";

function DishForm({ dish, categories, onClose, onSaved }) {
  const isNew = !dish;
  const [f, setF] = useState({
    id: dish?.id || "",
    name: dish?.name || "",
    price: dish?.price ?? "",
    category: dish?.category || "main",
    available: dish?.available ?? true,
  });
  const [error, setError] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    try {
      const body = {
        name: f.name,
        price: Number(f.price),
        category: f.category.trim().toLowerCase(),
        available: f.available,
      };
      if (isNew) {
        await api("/admin/menu", { method: "POST", body: { id: f.id.trim().toLowerCase(), ...body } });
      } else {
        await api(`/admin/menu/${dish.id}`, { method: "PUT", body });
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{isNew ? "Нова страва" : "Редагувати страву"}</h2>
        <div className="grid2">
          <div>
            <label>Код (латиницею, напр. varenyky)</label>
            <input value={f.id} onChange={set("id")} disabled={!isNew} required pattern="[a-zA-Z0-9_-]{1,40}" />
          </div>
          <div>
            <label>Назва</label>
            <input value={f.name} onChange={set("name")} required maxLength={80} />
          </div>
          <div>
            <label>Ціна, ₴</label>
            <input type="number" min="1" max="100000" value={f.price} onChange={set("price")} required />
          </div>
          <div>
            <label>Категорія</label>
            <input list="categories" value={f.category} onChange={set("category")} required />
            <datalist id="categories">
              {categories.map((c) => (
                <option key={c} value={c}>
                  {menuCategoryLabel(c)}
                </option>
              ))}
            </datalist>
          </div>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={f.available}
            onChange={(e) => setF({ ...f, available: e.target.checked })}
          />
          Страва доступна гостям
        </label>
        {error && <div className="error">{error}</div>}
        <div className="row-end">
          <button type="button" className="btn" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn primary">Зберегти</button>
        </div>
      </form>
    </div>
  );
}

// «Меню»: додавання, редагування, вимкнення («закінчилась») і видалення страв.
export default function MenuPage() {
  const [dishes, setDishes] = useState([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(undefined); // undefined - закрито, null - нова, об'єкт - редагування

  const load = useCallback(async () => {
    try {
      setError("");
      setDishes((await api("/admin/menu")).dishes);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => {
    const map = {};
    dishes.forEach((d) => (map[d.category] = [...(map[d.category] || []), d]));
    return Object.entries(map);
  }, [dishes]);

  async function toggle(d) {
    try {
      await api(`/admin/menu/${d.id}`, { method: "PUT", body: { available: !d.available } });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function remove(d) {
    if (!window.confirm(`Видалити «${d.name}» з меню?`)) return;
    try {
      await api(`/admin/menu/${d.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Меню" subtitle={`Страв у меню: ${dishes.length}`}>
        <button className="btn primary" onClick={() => setEditing(null)}>
          + Нова страва
        </button>
      </PageHead>

      {error && <div className="error banner">{error}</div>}

      {groups.map(([category, list]) => (
        <section key={category} className="menu-group">
          <h2>{menuCategoryLabel(category)}</h2>
          <div className="table">
            {list.map((d) => (
              <div key={d.id} className="tr menu-row nohover">
                <span className="menu-dish-name" data-label="Страва">
                  <img src={menuImageFor(d.id)} alt="" />
                  <span>
                    <strong>{d.name}</strong>
                    <div className="muted small">{d.id}</div>
                  </span>
                </span>
                <span data-label="Ціна">{money(d.price)}</span>
                <span data-label="Наявність">
                  <button className={d.available ? "badge ok" : "badge cancel"} onClick={() => toggle(d)}>
                    {d.available ? "• Є в наявності" : "• Закінчилась"}
                  </button>
                </span>
                <span className="row-gap" data-label="Дії">
                  <button className="btn" onClick={() => setEditing(d)}>
                    Редагувати
                  </button>
                  <button className="icon-btn" title="Видалити" onClick={() => remove(d)}>
                    🗑
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}

      {!error && dishes.length === 0 && <div className="empty muted">Меню порожнє</div>}

      {editing !== undefined && (
        <DishForm
          dish={editing}
          categories={groups.map(([c]) => c)}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            load();
          }}
        />
      )}
    </>
  );
}
