import json
import mimetypes
import os
import random
import re
import string
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from db import get_connection, init_db

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
TEMPLATE_PATH = os.path.join(BASE_DIR, "templates", "index.html")

VALID_ORDER_STATUSES = {"Received", "Preparing", "Plating", "Ready", "Served"}
VALID_TABLE_STATUSES = {"Available", "Occupied", "Reserved"}
VALID_RES_STATUSES = {"Confirmed", "Seated", "Completed", "Cancelled"}

PROMO_CODES = {
    "WELCOME10": {"type": "percent", "value": 10, "min_subtotal": 0, "label": "10% off welcome treat"},
    "CHEF15": {"type": "percent", "value": 15, "min_subtotal": 50, "label": "15% off orders $50+"},
    "DESSERT5": {"type": "flat", "value": 5, "min_subtotal": 25, "label": "$5 off orders $25+"},
}

RESTAURANT_INFO = {
    "name": "Saffron & Ember",
    "tagline": "Wood-Fired Modern Bistro & Artisanal Kitchen",
    "established": "2019",
    "chef_name": "Chef Matteo Bellini",
    "chef_note": "Every plate leaves our open oak-fired kitchen with seasonal farm produce, zero artificial preservatives, and transparent allergen care.",
    "address": "428 Mercer Courtyard, Culinary District",
    "phone": "+1 (555) 234-8910",
    "email": "concierge@saffronandember.com",
    "hours": [
        {"days": "Tue – Thu", "time": "11:30 AM – 10:30 PM"},
        {"days": "Fri – Sat", "time": "11:30 AM – 11:30 PM"},
        {"days": "Sunday Brunch & Dinner", "time": "10:30 AM – 10:00 PM"},
        {"days": "Monday", "time": "Closed for Dough & Stock Prep"},
    ],
    "amenities": [
        {"title": "Hygiene & Safety Grade", "value": "99 / 100 (Grade A+ Certified)"},
        {"title": "Complimentary Valet", "value": "Thu–Sun from 5:30 PM at West Gate"},
        {"title": "Guest Wi-Fi", "value": "SaffronGuest  •  Pass: ember2026"},
        {"title": "Allergen Kitchen Promise", "value": "Dedicated GF prep station & nut-free options"},
        {"title": "Average Kitchen Wait", "value": "12 – 18 mins fresh to table"},
        {"title": "Corkage & Celebrations", "value": "Complimentary birthday candle & dessert plating"},
    ],
    "promos": [
        {"code": "WELCOME10", "description": "10% off your first online or dine-in order"},
        {"code": "CHEF15", "description": "15% off orders $50 or more"},
        {"code": "DESSERT5", "description": "$5 off any order $25+"},
    ],
}


def generate_code(prefix):
    suffix = "".join(random.choices(string.digits, k=4))
    return f"{prefix}-{suffix}"


def row_to_menu(row):
    item = dict(row)
    try:
        item["dietary_tags"] = json.loads(item["dietary_tags"])
    except (ValueError, TypeError):
        item["dietary_tags"] = []
    item["is_available"] = bool(item["is_available"])
    item["is_bestseller"] = bool(item["is_bestseller"])
    return item


def row_to_order(row):
    order = dict(row)
    try:
        order["items"] = json.loads(order.pop("items_json"))
    except (ValueError, TypeError):
        order["items"] = []
    return order


def row_to_feedback(row):
    fb = dict(row)
    fb["would_recommend"] = bool(fb["would_recommend"])
    return fb


class RestaurantHandler(BaseHTTPRequestHandler):
    server_version = "SaffronEmberHTTP/1.0"

    def log_message(self, format, *args):
        # Keep console logs clean and readable
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {self.address_string()} - {format % args}")

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, status, message):
        self.send_json(status, {"error": message})

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            return None

    def serve_file(self, filepath):
        if not os.path.isfile(filepath):
            self.send_error_json(404, "File not found")
            return
        ctype, _ = mimetypes.guess_type(filepath)
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"
        with open(filepath, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if path == "/" or path == "/index.html":
            self.serve_file(TEMPLATE_PATH)
            return

        if path.startswith("/static/"):
            rel_path = path[len("/static/"):].lstrip("/")
            safe_path = os.path.normpath(os.path.join(STATIC_DIR, rel_path))
            if not safe_path.startswith(os.path.normpath(STATIC_DIR)):
                self.send_error_json(403, "Forbidden")
                return
            self.serve_file(safe_path)
            return

        if path == "/api/info":
            self.send_json(200, RESTAURANT_INFO)
            return

        if path == "/api/menu":
            self.handle_get_menu(query)
            return

        if path == "/api/tables":
            self.handle_get_tables()
            return

        if path == "/api/orders":
            self.handle_get_orders()
            return

        m_order = re.fullmatch(r"/api/orders/([A-Za-z0-9-]+)", path)
        if m_order:
            self.handle_get_single_order(m_order.group(1))
            return

        if path == "/api/reservations":
            self.handle_get_reservations()
            return

        if path == "/api/feedback":
            self.handle_get_feedback()
            return

        if path == "/api/service-requests":
            self.handle_get_service_requests()
            return

        if path == "/api/dashboard":
            self.handle_get_dashboard()
            return

        self.send_error_json(404, "Endpoint not found")

    def do_POST(self):
        path = urlparse(self.path).path
        data = self.read_json_body()
        if data is None:
            self.send_error_json(400, "Invalid JSON payload")
            return

        if path == "/api/menu":
            self.handle_create_menu(data)
            return
        if path == "/api/orders":
            self.handle_create_order(data)
            return
        if path == "/api/reservations":
            self.handle_create_reservation(data)
            return
        if path == "/api/feedback":
            self.handle_create_feedback(data)
            return
        if path == "/api/service-requests":
            self.handle_create_service_request(data)
            return

        self.send_error_json(404, "Endpoint not found")

    def do_PATCH(self):
        path = urlparse(self.path).path
        data = self.read_json_body()
        if data is None:
            self.send_error_json(400, "Invalid JSON payload")
            return

        m_menu = re.fullmatch(r"/api/menu/(\d+)", path)
        if m_menu:
            self.handle_update_menu(int(m_menu.group(1)), data)
            return

        m_table = re.fullmatch(r"/api/tables/(\d+)", path)
        if m_table:
            self.handle_update_table(int(m_table.group(1)), data)
            return

        m_order = re.fullmatch(r"/api/orders/(\d+)", path)
        if m_order:
            self.handle_update_order(int(m_order.group(1)), data)
            return

        m_res = re.fullmatch(r"/api/reservations/(\d+)", path)
        if m_res:
            self.handle_update_reservation(int(m_res.group(1)), data)
            return

        m_fb = re.fullmatch(r"/api/feedback/(\d+)", path)
        if m_fb:
            self.handle_reply_feedback(int(m_fb.group(1)), data)
            return

        m_sr = re.fullmatch(r"/api/service-requests/(\d+)", path)
        if m_sr:
            self.handle_update_service_request(int(m_sr.group(1)), data)
            return

        self.send_error_json(404, "Endpoint not found")

    def do_DELETE(self):
        path = urlparse(self.path).path
        m_menu = re.fullmatch(r"/api/menu/(\d+)", path)
        if m_menu:
            self.handle_delete_menu(int(m_menu.group(1)))
            return
        self.send_error_json(404, "Endpoint not found")

    # ---- Handlers ----

    def handle_get_menu(self, query):
        conn = get_connection()
        sql = "SELECT * FROM menu_items WHERE 1=1"
        params = []
        if "category" in query and query["category"][0] and query["category"][0] != "All":
            sql += " AND category = ?"
            params.append(query["category"][0])
        if query.get("available_only", ["0"])[0] == "1":
            sql += " AND is_available = 1"
        sql += " ORDER BY is_bestseller DESC, id ASC"
        rows = conn.execute(sql, params).fetchall()
        conn.close()
        self.send_json(200, {"items": [row_to_menu(r) for r in rows]})

    def handle_create_menu(self, data):
        name = str(data.get("name", "")).strip()
        category = str(data.get("category", "")).strip()
        description = str(data.get("description", "")).strip()
        try:
            price = float(data.get("price", 0))
        except (ValueError, TypeError):
            price = 0
        if not name or not category or not description or price <= 0:
            self.send_error_json(400, "Name, category, description, and positive price are required.")
            return

        prep_time = max(1, int(data.get("prep_time_min", 15)))
        calories = max(0, int(data.get("calories", 450)))
        spice_level = str(data.get("spice_level", "Mild")).strip() or "Mild"
        tags = data.get("dietary_tags", [])
        if isinstance(tags, str):
            tags = [t.strip() for t in tags.split(",") if t.strip()]
        allergens = str(data.get("allergens", "None")).strip() or "None"
        image_url = str(data.get("image_url", "")).strip() or "/static/images/dish-burrata-bruschetta.jpg"
        is_bestseller = 1 if data.get("is_bestseller") else 0

        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO menu_items (
                name, category, description, price, prep_time_min, calories,
                spice_level, dietary_tags, allergens, image_url, is_available,
                is_bestseller, rating
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 4.8)
            """,
            (
                name,
                category,
                description,
                round(price, 2),
                prep_time,
                calories,
                spice_level,
                json.dumps(tags),
                allergens,
                image_url,
                is_bestseller,
            ),
        )
        new_id = cur.lastrowid
        conn.commit()
        row = conn.execute("SELECT * FROM menu_items WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        self.send_json(201, {"item": row_to_menu(row)})

    def handle_update_menu(self, item_id, data):
        conn = get_connection()
        existing = conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Menu item not found")
            return

        is_available = int(bool(data["is_available"])) if "is_available" in data else existing["is_available"]
        is_bestseller = int(bool(data["is_bestseller"])) if "is_bestseller" in data else existing["is_bestseller"]
        price = round(float(data["price"]), 2) if "price" in data else existing["price"]
        if price <= 0:
            conn.close()
            self.send_error_json(400, "Price must be positive")
            return

        conn.execute(
            "UPDATE menu_items SET is_available = ?, is_bestseller = ?, price = ? WHERE id = ?",
            (is_available, is_bestseller, price, item_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()
        conn.close()
        self.send_json(200, {"item": row_to_menu(updated)})

    def handle_delete_menu(self, item_id):
        conn = get_connection()
        cur = conn.execute("DELETE FROM menu_items WHERE id = ?", (item_id,))
        conn.commit()
        conn.close()
        if cur.rowcount == 0:
            self.send_error_json(404, "Menu item not found")
            return
        self.send_json(200, {"deleted": item_id})

    def handle_get_tables(self):
        conn = get_connection()
        rows = conn.execute("SELECT * FROM restaurant_tables ORDER BY id ASC").fetchall()
        conn.close()
        tables = [dict(r) for r in rows]
        summary = {
            "total": len(tables),
            "available": sum(1 for t in tables if t["status"] == "Available"),
            "occupied": sum(1 for t in tables if t["status"] == "Occupied"),
            "reserved": sum(1 for t in tables if t["status"] == "Reserved"),
        }
        self.send_json(200, {"tables": tables, "summary": summary})

    def handle_update_table(self, table_id, data):
        conn = get_connection()
        existing = conn.execute("SELECT * FROM restaurant_tables WHERE id = ?", (table_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Table not found")
            return
        status = data.get("status", existing["status"])
        if status not in VALID_TABLE_STATUSES:
            conn.close()
            self.send_error_json(400, "Invalid table status")
            return
        guests = int(data.get("current_guests", existing["current_guests"]))
        if status == "Available":
            guests = 0
        elif guests <= 0 and status == "Occupied":
            guests = min(2, existing["capacity"])
        conn.execute(
            "UPDATE restaurant_tables SET status = ?, current_guests = ? WHERE id = ?",
            (status, max(0, guests), table_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM restaurant_tables WHERE id = ?", (table_id,)).fetchone()
        conn.close()
        self.send_json(200, {"table": dict(updated)})

    def handle_get_orders(self):
        conn = get_connection()
        rows = conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
        conn.close()
        self.send_json(200, {"orders": [row_to_order(r) for r in rows]})

    def handle_get_single_order(self, order_code):
        conn = get_connection()
        row = conn.execute("SELECT * FROM orders WHERE UPPER(order_code) = UPPER(?)", (order_code,)).fetchone()
        conn.close()
        if not row:
            self.send_error_json(404, "Order code not found")
            return
        self.send_json(200, {"order": row_to_order(row)})

    def handle_create_order(self, data):
        customer_name = str(data.get("customer_name", "")).strip()
        customer_phone = str(data.get("customer_phone", "")).strip()
        order_type = str(data.get("order_type", "Dine-In")).strip()
        table_number = str(data.get("table_number", "")).strip()
        special_instructions = str(data.get("special_instructions", "")).strip()
        promo_code = str(data.get("promo_code", "")).strip().upper()
        raw_items = data.get("items", [])

        if not customer_name:
            self.send_error_json(400, "Guest name is required to place an order.")
            return
        if order_type == "Dine-In" and not table_number:
            self.send_error_json(400, "Please select a table number for Dine-In orders.")
            return
        if not isinstance(raw_items, list) or len(raw_items) == 0:
            self.send_error_json(400, "Your cart is empty.")
            return

        conn = get_connection()
        verified_items = []
        subtotal = 0.0

        for entry in raw_items:
            try:
                item_id = int(entry.get("id"))
                qty = int(entry.get("qty", 1))
            except (ValueError, TypeError):
                continue
            if qty <= 0:
                continue
            menu_row = conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()
            if not menu_row or not menu_row["is_available"]:
                conn.close()
                self.send_error_json(400, f"Dish ID {item_id} is currently unavailable.")
                return
            line_price = float(menu_row["price"])
            subtotal += line_price * qty
            verified_items.append(
                {
                    "id": item_id,
                    "name": menu_row["name"],
                    "price": round(line_price, 2),
                    "qty": qty,
                    "note": str(entry.get("note", "")).strip()[:120],
                }
            )

        if not verified_items:
            conn.close()
            self.send_error_json(400, "No valid items in order.")
            return

        subtotal = round(subtotal, 2)
        discount = 0.0
        applied_promo = ""
        if promo_code in PROMO_CODES:
            rule = PROMO_CODES[promo_code]
            if subtotal >= rule["min_subtotal"]:
                applied_promo = promo_code
                if rule["type"] == "percent":
                    discount = round(subtotal * (rule["value"] / 100.0), 2)
                else:
                    discount = min(subtotal, float(rule["value"]))

        taxable = max(0.0, subtotal - discount)
        tax = round(taxable * 0.08, 2)
        try:
            tip = max(0.0, round(float(data.get("tip", 0)), 2))
        except (ValueError, TypeError):
            tip = 0.0
        total = round(taxable + tax + tip, 2)

        order_code = generate_code("ORD")
        while conn.execute("SELECT 1 FROM orders WHERE order_code = ?", (order_code,)).fetchone():
            order_code = generate_code("ORD")

        created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO orders (
                order_code, customer_name, customer_phone, order_type, table_number,
                items_json, subtotal, tax, discount, tip, total, promo_code,
                special_instructions, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Received', ?)
            """,
            (
                order_code,
                customer_name,
                customer_phone,
                order_type,
                table_number if order_type == "Dine-In" else "",
                json.dumps(verified_items),
                subtotal,
                tax,
                discount,
                tip,
                total,
                applied_promo,
                special_instructions,
                created_at,
            ),
        )
        new_id = cur.lastrowid

        # Automatically mark table as Occupied on dine-in order if available
        if order_type == "Dine-In" and table_number:
            conn.execute(
                "UPDATE restaurant_tables SET status = 'Occupied', current_guests = MAX(current_guests, 2) WHERE table_number = ?",
                (table_number,),
            )

        conn.commit()
        order_row = conn.execute("SELECT * FROM orders WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        self.send_json(201, {"order": row_to_order(order_row)})

    def handle_update_order(self, order_id, data):
        status = str(data.get("status", "")).strip()
        if status not in VALID_ORDER_STATUSES:
            self.send_error_json(400, "Invalid order status")
            return
        conn = get_connection()
        existing = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Order not found")
            return
        conn.execute("UPDATE orders SET status = ? WHERE id = ?", (status, order_id))
        conn.commit()
        updated = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        conn.close()
        self.send_json(200, {"order": row_to_order(updated)})

    def handle_get_reservations(self):
        conn = get_connection()
        rows = conn.execute("SELECT * FROM reservations ORDER BY res_date ASC, res_time ASC, id DESC").fetchall()
        conn.close()
        self.send_json(200, {"reservations": [dict(r) for r in rows]})

    def handle_create_reservation(self, data):
        guest_name = str(data.get("guest_name", "")).strip()
        guest_email = str(data.get("guest_email", "")).strip()
        guest_phone = str(data.get("guest_phone", "")).strip()
        res_date = str(data.get("res_date", "")).strip()
        res_time = str(data.get("res_time", "")).strip()
        zone_preference = str(data.get("zone_preference", "Main Dining")).strip()
        occasion = str(data.get("occasion", "Casual Dining")).strip()
        special_requests = str(data.get("special_requests", "")).strip()
        try:
            party_size = int(data.get("party_size", 2))
        except (ValueError, TypeError):
            party_size = 0

        if not guest_name or not guest_phone or not res_date or not res_time or party_size < 1:
            self.send_error_json(400, "Guest name, phone, date, time, and party size are required.")
            return

        conn = get_connection()
        booking_code = generate_code("RES")
        while conn.execute("SELECT 1 FROM reservations WHERE booking_code = ?", (booking_code,)).fetchone():
            booking_code = generate_code("RES")

        created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO reservations (
                booking_code, guest_name, guest_email, guest_phone, party_size,
                res_date, res_time, zone_preference, occasion, special_requests,
                status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)
            """,
            (
                booking_code,
                guest_name,
                guest_email,
                guest_phone,
                party_size,
                res_date,
                res_time,
                zone_preference,
                occasion,
                special_requests,
                created_at,
            ),
        )
        new_id = cur.lastrowid
        conn.commit()
        row = conn.execute("SELECT * FROM reservations WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        self.send_json(201, {"reservation": dict(row)})

    def handle_update_reservation(self, res_id, data):
        status = str(data.get("status", "")).strip()
        if status not in VALID_RES_STATUSES:
            self.send_error_json(400, "Invalid reservation status")
            return
        conn = get_connection()
        existing = conn.execute("SELECT * FROM reservations WHERE id = ?", (res_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Reservation not found")
            return
        conn.execute("UPDATE reservations SET status = ? WHERE id = ?", (status, res_id))
        conn.commit()
        updated = conn.execute("SELECT * FROM reservations WHERE id = ?", (res_id,)).fetchone()
        conn.close()
        self.send_json(200, {"reservation": dict(updated)})

    def handle_get_feedback(self):
        conn = get_connection()
        rows = conn.execute("SELECT * FROM feedback ORDER BY id DESC").fetchall()
        conn.close()
        items = [row_to_feedback(r) for r in rows]
        count = len(items)
        if count > 0:
            stats = {
                "count": count,
                "avg_overall": round(sum(f["overall_rating"] for f in items) / count, 2),
                "avg_food": round(sum(f["food_rating"] for f in items) / count, 2),
                "avg_service": round(sum(f["service_rating"] for f in items) / count, 2),
                "avg_ambience": round(sum(f["ambience_rating"] for f in items) / count, 2),
                "avg_cleanliness": round(sum(f["cleanliness_rating"] for f in items) / count, 2),
                "recommend_pct": round(100 * sum(1 for f in items if f["would_recommend"]) / count),
            }
        else:
            stats = {
                "count": 0,
                "avg_overall": 5.0,
                "avg_food": 5.0,
                "avg_service": 5.0,
                "avg_ambience": 5.0,
                "avg_cleanliness": 5.0,
                "recommend_pct": 100,
            }
        self.send_json(200, {"feedback": items, "stats": stats})

    def handle_create_feedback(self, data):
        guest_name = str(data.get("guest_name", "")).strip() or "Verified Guest"
        visit_type = str(data.get("visit_type", "Dine-In")).strip()
        title = str(data.get("title", "")).strip()
        comment = str(data.get("comment", "")).strip()
        favorite_dish = str(data.get("favorite_dish", "")).strip()
        would_recommend = 1 if data.get("would_recommend", True) else 0

        def clamp_star(val):
            try:
                return max(1, min(5, int(val)))
            except (ValueError, TypeError):
                return 5

        overall = clamp_star(data.get("overall_rating", 5))
        food = clamp_star(data.get("food_rating", overall))
        service = clamp_star(data.get("service_rating", overall))
        ambience = clamp_star(data.get("ambience_rating", overall))
        cleanliness = clamp_star(data.get("cleanliness_rating", overall))

        if not title or not comment:
            self.send_error_json(400, "Please include a review headline and your comments.")
            return

        created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO feedback (
                guest_name, visit_type, overall_rating, food_rating, service_rating,
                ambience_rating, cleanliness_rating, favorite_dish, title, comment,
                would_recommend, manager_reply, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
            """,
            (
                guest_name,
                visit_type,
                overall,
                food,
                service,
                ambience,
                cleanliness,
                favorite_dish,
                title,
                comment,
                would_recommend,
                created_at,
            ),
        )
        new_id = cur.lastrowid
        conn.commit()
        row = conn.execute("SELECT * FROM feedback WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        self.send_json(201, {"feedback": row_to_feedback(row)})

    def handle_reply_feedback(self, fb_id, data):
        reply = str(data.get("manager_reply", "")).strip()
        if not reply:
            self.send_error_json(400, "Reply message cannot be empty.")
            return
        conn = get_connection()
        existing = conn.execute("SELECT 1 FROM feedback WHERE id = ?", (fb_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Feedback entry not found")
            return
        conn.execute("UPDATE feedback SET manager_reply = ? WHERE id = ?", (reply, fb_id))
        conn.commit()
        row = conn.execute("SELECT * FROM feedback WHERE id = ?", (fb_id,)).fetchone()
        conn.close()
        self.send_json(200, {"feedback": row_to_feedback(row)})

    def handle_get_service_requests(self):
        conn = get_connection()
        rows = conn.execute("SELECT * FROM service_requests ORDER BY status ASC, id DESC").fetchall()
        conn.close()
        self.send_json(200, {"requests": [dict(r) for r in rows]})

    def handle_create_service_request(self, data):
        table_number = str(data.get("table_number", "")).strip()
        request_type = str(data.get("request_type", "")).strip()
        notes = str(data.get("notes", "")).strip()
        if not table_number or not request_type:
            self.send_error_json(400, "Table number and service request type are required.")
            return
        created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO service_requests (table_number, request_type, notes, status, created_at)
            VALUES (?, ?, ?, 'Open', ?)
            """,
            (table_number, request_type, notes, created_at),
        )
        new_id = cur.lastrowid
        conn.commit()
        row = conn.execute("SELECT * FROM service_requests WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        self.send_json(201, {"request": dict(row)})

    def handle_update_service_request(self, req_id, data):
        status = str(data.get("status", "Resolved")).strip()
        if status not in {"Open", "Resolved"}:
            self.send_error_json(400, "Invalid request status")
            return
        conn = get_connection()
        existing = conn.execute("SELECT 1 FROM service_requests WHERE id = ?", (req_id,)).fetchone()
        if not existing:
            conn.close()
            self.send_error_json(404, "Service request not found")
            return
        conn.execute("UPDATE service_requests SET status = ? WHERE id = ?", (status, req_id))
        conn.commit()
        row = conn.execute("SELECT * FROM service_requests WHERE id = ?", (req_id,)).fetchone()
        conn.close()
        self.send_json(200, {"request": dict(row)})

    def handle_get_dashboard(self):
        conn = get_connection()
        orders = conn.execute("SELECT total, status FROM orders").fetchall()
        tables = conn.execute("SELECT status FROM restaurant_tables").fetchall()
        reservations = conn.execute("SELECT status FROM reservations").fetchall()
        fb_avg = conn.execute("SELECT AVG(overall_rating) AS avg_r, COUNT(*) AS cnt FROM feedback").fetchone()
        open_requests = conn.execute("SELECT COUNT(*) FROM service_requests WHERE status = 'Open'").fetchone()[0]
        sold_out = conn.execute("SELECT COUNT(*) FROM menu_items WHERE is_available = 0").fetchone()[0]
        conn.close()

        total_revenue = round(sum(o["total"] for o in orders), 2)
        active_orders = sum(1 for o in orders if o["status"] != "Served")
        available_tables = sum(1 for t in tables if t["status"] == "Available")
        confirmed_res = sum(1 for r in reservations if r["status"] in ("Confirmed", "Seated"))

        self.send_json(
            200,
            {
                "total_revenue": total_revenue,
                "active_orders": active_orders,
                "total_orders": len(orders),
                "available_tables": available_tables,
                "total_tables": len(tables),
                "confirmed_reservations": confirmed_res,
                "avg_rating": round(fb_avg["avg_r"] or 5.0, 2),
                "review_count": fb_avg["cnt"],
                "open_service_requests": open_requests,
                "sold_out_dishes": sold_out,
            },
        )


def run_server(port=8000):
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", port), RestaurantHandler)
    print(f"Saffron & Ember Restaurant Management App running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    run_server(port)
