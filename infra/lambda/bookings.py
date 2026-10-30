import json
import os
import re
import uuid
from datetime import date as date_cls
from datetime import datetime
from decimal import Decimal

import boto3  # pyright: ignore[reportMissingImports]
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

dynamodb = boto3.resource("dynamodb")
bookings_table = dynamodb.Table(os.environ["BOOKINGS_TABLE"])
menu_table = dynamodb.Table(os.environ["MENU_TABLE"])

MAX_ITEMS_PER_ORDER = 20
MAX_QTY = 20

# Статуси: NEW -> CONFIRMED -> PREPARING -> COMPLETED (або CANCELLED)
TRANSITIONS = {
    "NEW": {"CONFIRMED", "CANCELLED"},
    "CONFIRMED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"COMPLETED"},
    "COMPLETED": set(),
    "CANCELLED": set(),
}


def _json_default(value):
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    raise TypeError(f"Unsupported type: {type(value)}")


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(body, default=_json_default, ensure_ascii=False),
    }


def _error(status, message):
    return _response(status, {"error": message})


def _parse_body(event):
    try:
        data = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


def _claims(event):
    ctx = (event.get("requestContext") or {}).get("authorizer") or {}
    return (ctx.get("jwt") or {}).get("claims") or {}


def _is_admin(claims):
    # API Gateway передає групи рядком на кшталт "[admin]" або "admin"
    groups = re.findall(r"[\w-]+", str(claims.get("cognito:groups", "")))
    return "admin" in groups


def _is_int(value, low, high):
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def _valid_date(value):
    if not isinstance(value, str):
        return False
    try:
        return date_cls.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def _valid_time(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.strptime(value, "%H:%M")
        return True
    except ValueError:
        return False


def _get_booking_items(booking_id):
    result = bookings_table.query(KeyConditionExpression=Key("pk").eq(f"BOOKING#{booking_id}"))
    meta = None
    orders = []
    for item in result.get("Items", []):
        if item["sk"] == "META":
            meta = item
        elif item["sk"].startswith("ORDER#"):
            orders.append(item)
    return meta, orders


def _booking_view(meta):
    return {
        "id": meta["pk"].split("#", 1)[1],
        "date": meta["date"],
        "time": meta["time"],
        "table": meta["table"],
        "guests": meta["guests"],
        "organizer": meta["organizer"],
        "phone": meta.get("phone", ""),
        "notes": meta.get("notes", ""),
        "prepaid": meta.get("prepaid", 0),
        "serve_time": meta.get("serve_time", ""),
        "status": meta["status"],
    }


def _totals(orders):
    total_amount = sum(o["subtotal"] for o in orders)
    total_items = sum(i["qty"] for o in orders for i in o["items"])
    return total_items, total_amount


def _build_summary(meta, orders):
    participants = [
        {"participant": o["participant"], "items": o["items"], "subtotal": o["subtotal"]}
        for o in sorted(orders, key=lambda o: o["participant"])
    ]
    total_items, total_amount = _totals(orders)
    prepaid = meta.get("prepaid", 0)

    warnings = []
    if len(participants) != meta["guests"]:
        warnings.append(
            f"Учасників у списку: {len(participants)}, гостей у бронюванні: {meta['guests']}"
        )

    return {
        "booking": _booking_view(meta),
        "participants": participants,
        "total_items": total_items,
        "total_amount": total_amount,
        "prepaid": prepaid,
        "amount_due": max(total_amount - prepaid, 0),
        "warnings": warnings,
    }


def _refresh_totals(booking_id):
    """Зберігає підсумки в META, щоб список замовлень не робив запит на кожне бронювання."""
    _, orders = _get_booking_items(booking_id)
    total_items, total_amount = _totals(orders)
    bookings_table.update_item(
        Key={"pk": f"BOOKING#{booking_id}", "sk": "META"},
        UpdateExpression="SET total_items = :i, total_amount = :a, participants_count = :p",
        ExpressionAttributeValues={":i": total_items, ":a": total_amount, ":p": len(orders)},
    )


def _set_status(booking_id, current, new):
    try:
        bookings_table.update_item(
            Key={"pk": f"BOOKING#{booking_id}", "sk": "META"},
            UpdateExpression="SET #s = :new",
            ConditionExpression="#s = :current",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":new": new, ":current": current},
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise
    return True


def create_booking(event):
    body = _parse_body(event)
    if body is None:
        return _error(400, "Invalid JSON")

    booking_date = body.get("date")
    booking_time = body.get("time")
    claims = _claims(event)
    # Організатор береться з токена; лише адміністратор може вказати ім'я гостя вручну
    if _is_admin(claims) and body.get("organizer"):
        organizer = body.get("organizer")
    else:
        organizer = claims.get("name") or claims.get("email")
    table = body.get("table")
    guests = body.get("guests")
    phone = body.get("phone", "")
    notes = body.get("notes", "")
    prepaid = body.get("prepaid", 0)
    serve_time = body.get("serve_time", "")

    if not _valid_date(booking_date):
        return _error(400, "date must be in YYYY-MM-DD format")
    if not _valid_time(booking_time):
        return _error(400, "time must be in HH:MM format")
    if not isinstance(organizer, str) or not 0 < len(organizer.strip()) <= 50:
        return _error(400, "organizer must be a string of 1-50 characters")
    if not _is_int(table, 1, 100):
        return _error(400, "table must be an integer from 1 to 100")
    if not _is_int(guests, 1, 30):
        return _error(400, "guests must be an integer from 1 to 30")
    if not isinstance(phone, str) or len(phone) > 30:
        return _error(400, "phone must be a string up to 30 characters")
    if not isinstance(notes, str) or len(notes) > 300:
        return _error(400, "notes must be a string up to 300 characters")
    if not _is_int(prepaid, 0, 1_000_000):
        return _error(400, "prepaid must be an integer from 0 to 1000000")
    if serve_time != "" and not _valid_time(serve_time):
        return _error(400, "serve_time must be in HH:MM format")

    booking_id = uuid.uuid4().hex[:8]
    bookings_table.put_item(
        Item={
            "pk": f"BOOKING#{booking_id}",
            "sk": "META",
            # Ключі індексу by_date: список бронювань за днем, відсортований за часом
            "gsi1pk": f"DATE#{booking_date}",
            "gsi1sk": f"{booking_time}#{booking_id}",
            "date": booking_date,
            "time": booking_time,
            "table": table,
            "guests": guests,
            "organizer": organizer.strip(),
            "organizer_id": claims.get("sub", ""),
            "phone": phone.strip(),
            "notes": notes.strip(),
            "prepaid": prepaid,
            "serve_time": serve_time,
            "status": "NEW",
            "total_items": 0,
            "total_amount": 0,
            "participants_count": 0,
        }
    )
    return _response(201, {"id": booking_id, "status": "NEW"})


def list_bookings(event):
    params = event.get("queryStringParameters") or {}
    day = params.get("date")
    status_filter = params.get("status")

    if not _valid_date(day):
        return _error(400, "date query parameter is required (YYYY-MM-DD)")
    if status_filter is not None and status_filter not in TRANSITIONS:
        return _error(400, "Unknown status")

    items = []
    kwargs = {
        "IndexName": "by_date",
        "KeyConditionExpression": Key("gsi1pk").eq(f"DATE#{day}"),
    }
    while True:
        result = bookings_table.query(**kwargs)
        items.extend(result.get("Items", []))
        if "LastEvaluatedKey" not in result:
            break
        kwargs["ExclusiveStartKey"] = result["LastEvaluatedKey"]

    bookings = []
    for meta in items:
        if status_filter and meta["status"] != status_filter:
            continue
        view = _booking_view(meta)
        total_amount = meta.get("total_amount", 0)
        view["total_items"] = meta.get("total_items", 0)
        view["total_amount"] = total_amount
        view["participants_count"] = meta.get("participants_count", 0)
        view["amount_due"] = max(total_amount - view["prepaid"], 0)
        bookings.append(view)

    stats = {
        "bookings": len(bookings),
        "guests": sum(b["guests"] for b in bookings),
        "needs_attention": sum(1 for b in bookings if b["status"] == "NEW"),
    }
    return _response(200, {"date": day, "stats": stats, "bookings": bookings})


def put_order(event):
    booking_id = event["pathParameters"]["id"]
    body = _parse_body(event)
    if body is None:
        return _error(400, "Invalid JSON")

    participant = body.get("participant")
    items = body.get("items")

    if not isinstance(participant, str) or not 0 < len(participant.strip()) <= 50:
        return _error(400, "participant must be a string of 1-50 characters")
    if not isinstance(items, list) or len(items) > MAX_ITEMS_PER_ORDER:
        return _error(400, f"items must be a list of up to {MAX_ITEMS_PER_ORDER} entries")

    meta, _ = _get_booking_items(booking_id)
    if meta is None:
        return _error(404, "Booking not found")
    if meta["status"] != "NEW":
        return _error(409, "Order can no longer be edited")

    lines = []
    subtotal = 0
    for entry in items:
        dish_id = entry.get("dish_id") if isinstance(entry, dict) else None
        qty = entry.get("qty") if isinstance(entry, dict) else None
        if not isinstance(dish_id, str) or not dish_id:
            return _error(400, "Each item needs a dish_id")
        if not _is_int(qty, 1, MAX_QTY):
            return _error(400, f"qty must be an integer from 1 to {MAX_QTY}")

        # Ціна береться ТІЛЬКИ з таблиці меню, а не з запиту клієнта
        dish = menu_table.get_item(Key={"pk": "MENU", "sk": f"DISH#{dish_id}"}).get("Item")
        if dish is None:
            return _error(400, f"Unknown dish: {dish_id}")

        price = dish["price"]
        line_total = price * qty
        subtotal += line_total
        lines.append(
            {
                "dish_id": dish_id,
                "name": dish["name"],
                "price": price,
                "qty": qty,
                "line_total": line_total,
            }
        )

    name = participant.strip()
    bookings_table.put_item(
        Item={
            "pk": f"BOOKING#{booking_id}",
            "sk": f"ORDER#{name}",
            "participant": name,
            "items": lines,
            "subtotal": subtotal,
        }
    )
    _refresh_totals(booking_id)
    return _response(200, {"participant": name, "items": lines, "subtotal": subtotal})


def get_summary(event):
    booking_id = event["pathParameters"]["id"]
    meta, orders = _get_booking_items(booking_id)
    if meta is None:
        return _error(404, "Booking not found")
    return _response(200, _build_summary(meta, orders))


def confirm_booking(event):
    """Підтвердження організатором: потрібна хоча б одна страва."""
    booking_id = event["pathParameters"]["id"]
    meta, orders = _get_booking_items(booking_id)
    if meta is None:
        return _error(404, "Booking not found")
    claims = _claims(event)
    if meta.get("organizer_id") != claims.get("sub") and not _is_admin(claims):
        return _error(403, "Only the organizer can confirm the booking")
    if meta["status"] != "NEW":
        return _error(409, "Booking is already confirmed")

    summary = _build_summary(meta, orders)
    if summary["total_items"] == 0:
        return _error(400, "Cannot confirm: no dishes in the order")

    if not _set_status(booking_id, "NEW", "CONFIRMED"):
        return _error(409, "Booking is already confirmed")

    summary["booking"]["status"] = "CONFIRMED"
    return _response(200, summary)


def update_status(event):
    """Зміна статусу адміністратором (пізніше захистимо групою admin у Cognito)."""
    booking_id = event["pathParameters"]["id"]
    body = _parse_body(event)
    if body is None:
        return _error(400, "Invalid JSON")

    new_status = body.get("status")
    if new_status not in TRANSITIONS:
        return _error(400, "Unknown status")

    meta, _ = _get_booking_items(booking_id)
    if meta is None:
        return _error(404, "Booking not found")

    current = meta["status"]
    if new_status not in TRANSITIONS[current]:
        return _error(409, f"Cannot change status from {current} to {new_status}")

    if not _set_status(booking_id, current, new_status):
        return _error(409, "Status was changed by someone else, reload and try again")
    return _response(200, {"id": booking_id, "status": new_status})


ROUTES = {
    "POST /bookings": create_booking,
    "GET /bookings": list_bookings,
    "POST /bookings/{id}/orders": put_order,
    "GET /bookings/{id}/summary": get_summary,
    "POST /bookings/{id}/confirm": confirm_booking,
    "PATCH /bookings/{id}/status": update_status,
}


ADMIN_ROUTES = {"GET /bookings", "PATCH /bookings/{id}/status"}


def handler(event, context):
    route_key = event.get("routeKey")
    route = ROUTES.get(route_key)
    if route is None:
        return _error(404, "Not found")
    if route_key in ADMIN_ROUTES and not _is_admin(_claims(event)):
        return _error(403, "Admin access required")
    try:
        return route(event)
    except Exception as exc:  # деталі лише в логах, клієнту - загальне повідомлення
        print(f"Unhandled error: {exc!r}")
        return _error(500, "Internal error")
