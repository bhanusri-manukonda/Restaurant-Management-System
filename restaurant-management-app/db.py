import json
import os
import sqlite3
from datetime import datetime, timedelta

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "restaurant.db")


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS menu_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            price REAL NOT NULL,
            prep_time_min INTEGER NOT NULL DEFAULT 15,
            calories INTEGER NOT NULL DEFAULT 450,
            spice_level TEXT NOT NULL DEFAULT 'Mild',
            dietary_tags TEXT NOT NULL DEFAULT '[]',
            allergens TEXT NOT NULL DEFAULT 'None',
            image_url TEXT NOT NULL,
            is_available INTEGER NOT NULL DEFAULT 1,
            is_bestseller INTEGER NOT NULL DEFAULT 0,
            rating REAL NOT NULL DEFAULT 4.8
        );

        CREATE TABLE IF NOT EXISTS restaurant_tables (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            table_number TEXT NOT NULL UNIQUE,
            zone TEXT NOT NULL,
            capacity INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'Available',
            current_guests INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_code TEXT NOT NULL UNIQUE,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL DEFAULT '',
            order_type TEXT NOT NULL DEFAULT 'Dine-In',
            table_number TEXT NOT NULL DEFAULT '',
            items_json TEXT NOT NULL,
            subtotal REAL NOT NULL,
            tax REAL NOT NULL,
            discount REAL NOT NULL DEFAULT 0,
            tip REAL NOT NULL DEFAULT 0,
            total REAL NOT NULL,
            promo_code TEXT NOT NULL DEFAULT '',
            special_instructions TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Received',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS reservations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_code TEXT NOT NULL UNIQUE,
            guest_name TEXT NOT NULL,
            guest_email TEXT NOT NULL DEFAULT '',
            guest_phone TEXT NOT NULL,
            party_size INTEGER NOT NULL,
            res_date TEXT NOT NULL,
            res_time TEXT NOT NULL,
            zone_preference TEXT NOT NULL DEFAULT 'Main Dining',
            occasion TEXT NOT NULL DEFAULT 'Casual Dining',
            special_requests TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Confirmed',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guest_name TEXT NOT NULL,
            visit_type TEXT NOT NULL DEFAULT 'Dine-In',
            overall_rating INTEGER NOT NULL,
            food_rating INTEGER NOT NULL,
            service_rating INTEGER NOT NULL,
            ambience_rating INTEGER NOT NULL,
            cleanliness_rating INTEGER NOT NULL,
            favorite_dish TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            comment TEXT NOT NULL,
            would_recommend INTEGER NOT NULL DEFAULT 1,
            manager_reply TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS service_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            table_number TEXT NOT NULL,
            request_type TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Open',
            created_at TEXT NOT NULL
        );
        """
    )

    # Seed menu items if empty
    if cur.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0] == 0:
        menu_seed = [
            (
                "Burrata & Heirloom Bruschetta",
                "Starters",
                "Creamy Pugliese burrata over charred sourdough toast with sweet heirloom tomatoes, cold-pressed basil oil, and 12-year aged balsamic glaze.",
                14.50,
                10,
                380,
                "None",
                json.dumps(["Vegetarian", "Chef's Special"]),
                "Dairy, Gluten",
                "/static/images/dish-burrata-bruschetta.jpg",
                1,
                1,
                4.9,
            ),
            (
                "Crispy Herb Calamari & Aioli",
                "Starters",
                "Lightly dusted tender calamari rings flash-fried with crispy rosemary, lemon zest, and house-whipped roasted garlic saffron aioli.",
                16.00,
                12,
                440,
                "Mild",
                json.dumps(["High Protein"]),
                "Shellfish, Egg, Gluten",
                "/static/images/dish-calamari.svg",
                1,
                0,
                4.7,
            ),
            (
                "Neapolitan Margherita Burrata Pizza",
                "Wood-Fired",
                "72-hour fermented dough blistered in our 850°F oak oven with San Marzano DOP tomatoes, fior di latte, sweet basil, and extra virgin olive oil.",
                21.00,
                14,
                740,
                "None",
                json.dumps(["Vegetarian", "Bestseller"]),
                "Dairy, Gluten",
                "/static/images/dish-woodfired-pizza.svg",
                1,
                1,
                4.9,
            ),
            (
                "Black Truffle Wild Mushroom Tagliatelle",
                "Mains & Pasta",
                "Fresh handmade egg tagliatelle tossed in aromatic Périgord black truffle cream, roasted chanterelles, thyme, and 24-month Parmigiano-Reggiano.",
                26.50,
                16,
                690,
                "None",
                json.dumps(["Vegetarian", "Bestseller", "Chef's Special"]),
                "Dairy, Gluten, Egg",
                "/static/images/dish-truffle-tagliatelle.svg",
                1,
                1,
                5.0,
            ),
            (
                "Saffron Butter Seared Atlantic Salmon",
                "Mains & Pasta",
                "Crispy-skin Norwegian salmon fillet served over golden saffron beurre blanc, char-grilled green asparagus, and herb-confit baby potatoes.",
                31.00,
                18,
                620,
                "Mild",
                json.dumps(["Gluten-Free", "Chef's Special"]),
                "Fish, Dairy",
                "/static/images/dish-saffron-salmon.svg",
                1,
                1,
                4.9,
            ),
            (
                "Herb-Crusted Free-Range Chicken Supreme",
                "Mains & Pasta",
                "Pan-roasted chicken breast glazed in thyme-lemon pan jus with silky roasted garlic pomme purée and honey-glazed baby carrots.",
                25.00,
                20,
                590,
                "Mild",
                json.dumps(["Gluten-Free", "High Protein"]),
                "Dairy",
                "/static/images/dish-herb-chicken.svg",
                1,
                0,
                4.8,
            ),
            (
                "Mediterranean Harvest Grain Bowl",
                "Bowls & Salads",
                "Warm farro & quinoa topped with crispy spiced chickpeas, sliced avocado, roasted sweet potato, pickled red cabbage, toasted sesame, and lemon-tahini.",
                18.50,
                12,
                510,
                "Mild",
                json.dumps(["Vegan", "Dairy-Free"]),
                "Sesame, Gluten (Farro)",
                "/static/images/dish-harvest-bowl.svg",
                1,
                0,
                4.8,
            ),
            (
                "Warm Belgian Chocolate Lava Cake",
                "Desserts",
                "70% Valrhona dark chocolate cake with a warm molten center, served alongside Madagascar vanilla bean gelato, fresh raspberries, and mint.",
                13.00,
                14,
                540,
                "None",
                json.dumps(["Vegetarian", "Bestseller"]),
                "Dairy, Egg, Gluten",
                "/static/images/dish-lava-cake.jpg",
                1,
                1,
                4.9,
            ),
            (
                "Espresso Mascarpone Tiramisu",
                "Desserts",
                "Savoiardi biscuits steeped in single-origin espresso, layered with airy whipped mascarpone sabayon and dusted with Valrhona cocoa.",
                12.50,
                8,
                420,
                "None",
                json.dumps(["Vegetarian"]),
                "Dairy, Egg, Gluten",
                "/static/images/dish-tiramisu.svg",
                1,
                0,
                4.8,
            ),
            (
                "Blood Orange & Rosemary Craft Spritz",
                "Beverages",
                "Zero-proof botanical aperitif shaken with cold-pressed blood orange, muddled blackberries, aromatic smoked rosemary, and crisp sparkling tonic.",
                9.50,
                5,
                110,
                "None",
                json.dumps(["Vegan", "Gluten-Free", "Zero-Proof"]),
                "None",
                "/static/images/dish-berry-spritz.jpg",
                1,
                1,
                4.9,
            ),
        ]
        cur.executemany(
            """
            INSERT INTO menu_items (
                name, category, description, price, prep_time_min, calories,
                spice_level, dietary_tags, allergens, image_url, is_available,
                is_bestseller, rating
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            menu_seed,
        )

    # Seed restaurant tables if empty
    if cur.execute("SELECT COUNT(*) FROM restaurant_tables").fetchone()[0] == 0:
        tables_seed = [
            ("T1", "Main Dining", 2, "Available", 0),
            ("T2", "Main Dining", 4, "Occupied", 3),
            ("T3", "Main Dining", 4, "Available", 0),
            ("T4", "Main Dining", 6, "Reserved", 0),
            ("T5", "Garden Patio", 2, "Available", 0),
            ("T6", "Garden Patio", 4, "Occupied", 4),
            ("T7", "Garden Patio", 4, "Available", 0),
            ("T8", "Chef's Counter", 2, "Occupied", 2),
            ("T9", "Chef's Counter", 2, "Available", 0),
            ("T10", "Private Lounge", 8, "Reserved", 0),
        ]
        cur.executemany(
            """
            INSERT INTO restaurant_tables (table_number, zone, capacity, status, current_guests)
            VALUES (?, ?, ?, ?, ?)
            """,
            tables_seed,
        )

    # Seed initial orders if empty
    if cur.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 0:
        now = datetime.now()
        orders_seed = [
            (
                "ORD-1041",
                "Aarav Sharma",
                "+1 555-0142",
                "Dine-In",
                "T2",
                json.dumps([
                    {"id": 1, "name": "Burrata & Heirloom Bruschetta", "price": 14.50, "qty": 1, "note": "Extra basil oil"},
                    {"id": 4, "name": "Black Truffle Wild Mushroom Tagliatelle", "price": 26.50, "qty": 2, "note": ""},
                    {"id": 10, "name": "Blood Orange & Rosemary Craft Spritz", "price": 9.50, "qty": 2, "note": "Light ice"},
                ]),
                86.50,
                6.92,
                0.00,
                12.00,
                105.42,
                "",
                "Please serve bruschetta first.",
                "Preparing",
                (now - timedelta(minutes=14)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
            (
                "ORD-1042",
                "Elena Rostova",
                "+1 555-0198",
                "Dine-In",
                "T6",
                json.dumps([
                    {"id": 3, "name": "Neapolitan Margherita Burrata Pizza", "price": 21.00, "qty": 1, "note": "Well done crust"},
                    {"id": 5, "name": "Saffron Butter Seared Atlantic Salmon", "price": 31.00, "qty": 1, "note": ""},
                    {"id": 8, "name": "Warm Belgian Chocolate Lava Cake", "price": 13.00, "qty": 1, "note": "Happy Birthday candle"},
                ]),
                65.00,
                5.20,
                6.50,
                10.00,
                73.70,
                "WELCOME10",
                "Celebrating a birthday at table T6.",
                "Plating",
                (now - timedelta(minutes=22)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
            (
                "ORD-1043",
                "Marcus Vance",
                "+1 555-0177",
                "Takeaway",
                "",
                json.dumps([
                    {"id": 7, "name": "Mediterranean Harvest Grain Bowl", "price": 18.50, "qty": 2, "note": "Tahini on side"},
                ]),
                37.00,
                2.96,
                0.00,
                4.00,
                43.96,
                "",
                "Include extra napkins please.",
                "Ready",
                (now - timedelta(minutes=30)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
        ]
        cur.executemany(
            """
            INSERT INTO orders (
                order_code, customer_name, customer_phone, order_type, table_number,
                items_json, subtotal, tax, discount, tip, total, promo_code,
                special_instructions, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            orders_seed,
        )

    # Seed reservations if empty
    if cur.execute("SELECT COUNT(*) FROM reservations").fetchone()[0] == 0:
        today_str = datetime.now().strftime("%Y-%m-%d")
        tomorrow_str = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        res_seed = [
            (
                "RES-8821",
                "Sophia Chen",
                "sophia.chen@example.com",
                "+1 555-0165",
                4,
                today_str,
                "19:30",
                "Garden Patio",
                "Anniversary",
                "Corner patio table with warm lighting if possible.",
                "Confirmed",
                now_str,
            ),
            (
                "RES-8822",
                "Liam O'Connor",
                "liam.oc@example.com",
                "+1 555-0133",
                6,
                today_str,
                "20:00",
                "Private Lounge",
                "Business Dinner",
                "One guest has a nut allergy.",
                "Confirmed",
                now_str,
            ),
            (
                "RES-8823",
                "Priya Nair",
                "priya.n@example.com",
                "+1 555-0124",
                2,
                tomorrow_str,
                "18:45",
                "Chef's Counter",
                "Date Night",
                "Excited to watch the open kitchen!",
                "Confirmed",
                now_str,
            ),
        ]
        cur.executemany(
            """
            INSERT INTO reservations (
                booking_code, guest_name, guest_email, guest_phone, party_size,
                res_date, res_time, zone_preference, occasion, special_requests,
                status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            res_seed,
        )

    # Seed feedback if empty
    if cur.execute("SELECT COUNT(*) FROM feedback").fetchone()[0] == 0:
        now = datetime.now()
        fb_seed = [
            (
                "Meera Krishnan",
                "Dine-In",
                5,
                5,
                5,
                5,
                5,
                "Black Truffle Wild Mushroom Tagliatelle",
                "Unforgettable evening and attentive service!",
                "Our server noticed we were celebrating our engagement and brought complimentary berry spritzes! The truffle tagliatelle was velvety and rich, and the digital table request bell got us water refills in under a minute.",
                1,
                "Thank you so much, Meera! Congratulations on your engagement — it was an honor celebrating with you.",
                (now - timedelta(days=1)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
            (
                "Daniel Brooks",
                "Dine-In",
                5,
                5,
                4,
                5,
                5,
                "Saffron Butter Seared Atlantic Salmon",
                "Crispy skin perfection & spotless dining room",
                "Loved seeing exact prep times and allergen info right on the menu card. The saffron salmon was cooked medium-rare just as requested, and the patio ambience felt cozy and upscale.",
                1,
                "Thrilled you loved the salmon and our transparent menu details, Daniel! See you again soon.",
                (now - timedelta(days=2)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
            (
                "Hannah Alverez",
                "Takeaway",
                4,
                5,
                4,
                4,
                5,
                "Mediterranean Harvest Grain Bowl",
                "Fresh, vibrant vegan options & fast pickup",
                "So rare to find a bistro that treats plant-based bowls with the same culinary care as mains. Live order tracker told me the exact minute it was packed and ready.",
                1,
                "",
                (now - timedelta(days=3)).strftime("%Y-%m-%d %H:%M:%S"),
            ),
        ]
        cur.executemany(
            """
            INSERT INTO feedback (
                guest_name, visit_type, overall_rating, food_rating, service_rating,
                ambience_rating, cleanliness_rating, favorite_dish, title, comment,
                would_recommend, manager_reply, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            fb_seed,
        )

    # Seed one active service request for demo realism
    if cur.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO service_requests (table_number, request_type, notes, status, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                "T2",
                "Chilled Water Refill",
                "Sparkling water with lime slices please",
                "Open",
                datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            ),
        )

    conn.commit()
    conn.close()
