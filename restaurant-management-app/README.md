# Saffron & Ember — Restaurant Management App

A full-stack **Restaurant Management & Customer Experience Suite** built with **HTML5, CSS3, Vanilla JavaScript, Python 3, and SQLite** (zero external dependencies required).

## Key Features

### Customer Satisfaction & Dining Experience
- **Interactive Digital Menu & Classic Printable Menu Card**:
  - 10 curated dishes with photos/illustrations, prep time, calorie counts, spice levels, dietary tags (`Vegan`, `Vegetarian`, `Gluten-Free`, `Chef's Special`, `Bestseller`), and explicit allergen labeling.
  - Search, category pills, dietary filters, sorting, and per-dish custom kitchen notes.
  - Classic fine-dining **Menu Card modal** with 1-click print support.
- **Real-Time Table Availability & Reservations**:
  - Live floor map across *Main Dining*, *Garden Patio*, *Chef's Counter*, and *Private Lounge*.
  - Instant booking with party size, occasion (Birthday, Anniversary, Date Night), dietary requests, and confirmation code (`RES-XXXX`).
- **Seamless Ordering, Promo Codes & Live Kitchen Tracker**:
  - Dine-In (by Table #), Takeaway, or Delivery ordering with promo codes (`WELCOME10`, `CHEF15`, `DESSERT5`), tip calculator, and server-verified pricing.
  - 5-stage live order progress stepper (`Received → Preparing → Plating → Ready → Served`) and itemized digital receipt.
- **Instant Table Concierge Bell**:
  - Zero-wait 1-click dine-in guest requests (*Chilled Water Refill*, *Call Server*, *Request Bill*, *Extra Cutlery*, *Ask the Chef*, *Take-Home Boxes*).
- **Multi-Aspect Customer Feedback & Satisfaction Hub**:
  - Rate Overall Experience, Food Quality, Service Speed, Ambience, and Cleanliness individually, tag a favorite dish, and view aggregated satisfaction scorecards and manager replies.
- **Complete Hospitality Details**:
  - Opening hours, valet parking, guest Wi-Fi credentials, Grade A+ hygiene score (`99/100`), chef's allergen promise, and active promo codes.

### Staff & Manager Operations Portal
- **Live KPI Overview**: Total revenue, active kitchen orders, open service bells, available tables, confirmed reservations, and guest rating average.
- **Kitchen Order Queue**: Advance orders through kitchen stages with 1 click.
- **Floor & Table Control**: Update table statuses (`Available`, `Occupied`, `Reserved`).
- **Menu & Inventory Manager**: Toggle `In Stock / Sold Out`, delete items, or publish new dishes directly to the live menu.
- **Service Bell Queue, Reservations & Review Responses**: Resolve live table requests, seat/complete reservations, and reply to guest reviews.

## How to Run

1. Open a terminal inside `restaurant-management-app`:
   ```bash
   cd restaurant-management-app
   python app.py
   ```
2. Open your browser to:
   **http://127.0.0.1:8000**

> On first launch, `app.py` automatically creates and seeds `restaurant.db` (SQLite) with realistic sample dishes, tables, orders, reservations, service requests, and reviews.
