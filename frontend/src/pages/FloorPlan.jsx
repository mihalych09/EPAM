import { Badge, PageHead } from "../common";
import { HALLS, seatingLabel, TABLE_CAPACITIES } from "../seating";

// «План залу»: які столики зайняті на обрану дату (скасовані не враховуються).
export default function FloorPlan({ date, onDate, bookings, onOpen }) {
  const active = bookings.filter((booking) => booking.status !== "CANCELLED");
  const byTable = (hall, table) =>
    active
      .filter((booking) => {
        const assignedTables = booking.tables?.length ? booking.tables : booking.table ? [booking.table] : [];
        return (booking.hall ?? 1) === hall && assignedTables.includes(table);
      })
      .sort((a, b) => a.time.localeCompare(b.time));
  const busy = HALLS.reduce(
    (count, hall) => count + TABLE_CAPACITIES.filter((_, index) => byTable(hall, index + 1).length > 0).length,
    0
  );

  return (
    <>
      <PageHead title="План залу" subtitle={`Зайнято столиків: ${busy} із ${HALLS.length * TABLE_CAPACITIES.length}`}>
        <input type="date" value={date} onChange={(e) => onDate(e.target.value)} />
      </PageHead>

      {HALLS.map((hall) => (
        <section key={hall} className="hall-section">
          <h2>Зал {hall}</h2>
          <div className="floor-grid">
            {TABLE_CAPACITIES.map((capacity, index) => {
              const number = index + 1;
              const list = byTable(hall, number);
              return (
                <div key={number} className={list.length ? "table-card busy" : "table-card"}>
                  <div className="table-num">Столик {number}</div>
                  <div className="muted small">До {capacity} гостей</div>
                  {list.length === 0 && <div className="muted small">Вільний</div>}
                  {list.map((booking) => (
                    <button key={booking.id} className="mini-row" onClick={() => onOpen(booking.id)}>
                      <span>
                        {booking.time} · {booking.organizer}
                        <div className="muted small">{booking.guests} гостей · {seatingLabel(booking)}</div>
                      </span>
                      <Badge status={booking.status} />
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
