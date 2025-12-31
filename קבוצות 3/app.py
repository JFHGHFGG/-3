# app.py
import os
import json
import threading
import time
from datetime import datetime, timedelta, timezone
from functools import wraps
from flask import Flask, render_template, jsonify, request, session, redirect, url_for

from db import init_db, get_db
init_db()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "user_data")
CITIES_FILE = os.path.join(BASE_DIR, "cities.json")
SETTINGS_FILE = os.path.join(BASE_DIR, "settings.json")
SENSORS_FILE = os.path.join(BASE_DIR, "sensors.json")

os.makedirs(DATA_DIR, exist_ok=True)

app = Flask(__name__, template_folder="templates", static_folder="static")
app.secret_key = os.environ.get("SMARTCTL_SECRET") or "change_this_secret_to_random"

# defaults
DEFAULT_DEVICES = [
    {"id": i, "name": f"קונטקטור {i}", "state": False, "schedule": None, "manual_override": False}
    for i in range(1, 6)
]

# files helpers

import json
from db import get_db

def load_devices(username):
    db = get_db()
    c = db.cursor()

    c.execute("""
        SELECT id, name, state, schedule, manual_override
        FROM devices
        WHERE username=?
    """, (username,))

    rows = c.fetchall()
    db.close()

    devices = []
    for r in rows:
        devices.append({
            "id": r[0],
            "name": r[1],
            "state": bool(r[2]),
            "schedule": json.loads(r[3]) if r[3] else None,
            "manual_override": bool(r[4])
        })

    return devices

def get_user_data_file(username):
    # פונקציה ריקה לצורך תאימות לאחור – לא משתמשים בה יותר
    return None

def save_devices(username, devices):
    db = get_db()
    c = db.cursor()

    c.execute("DELETE FROM devices WHERE username=?", (username,))

    for d in devices:
        c.execute("""
            INSERT INTO devices
            (username, name, state, schedule, manual_override)
            VALUES (?, ?, ?, ?, ?)
        """, (
            username,
            d["name"],
            int(d["state"]),
            json.dumps(d["schedule"], ensure_ascii=False) if d["schedule"] else None,
            int(d["manual_override"])
        ))

    db.commit()
    db.close()

def load_rows(username):
    db = get_db()
    c = db.cursor()
    c.execute("""
        SELECT id, title, is_open, sort_order
        FROM rows
        WHERE username=?
        ORDER BY sort_order ASC
    """, (username,))
    rows = [
        {
            "id": r[0],
            "title": r[1],
            "is_open": bool(r[2]),
            "order": r[3]
        }
        for r in c.fetchall()
    ]
    db.close()
    return rows

def load_users():
    db = get_db()
    c = db.cursor()
    c.execute("SELECT username, password, role FROM users")
    rows = c.fetchall()
    db.close()

    users = {}
    for u, p, r in rows:
        users[u] = {"password": p, "role": r}
    return users

def load_settings():
    if os.path.exists(SETTINGS_FILE):
        try:
            with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except:
            pass
    return {"theme": "dark", "primaryColor": "#d4af37", "lang": "he", "poll": 1500}

def save_settings(data):
    try:
        with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print("[ERROR] save_settings:", e)

# sensors storage (global simple)
if not os.path.exists(SENSORS_FILE):
    with open(SENSORS_FILE, "w", encoding="utf-8") as f:
        json.dump({}, f, ensure_ascii=False, indent=2)

def load_sensors():
    try:
        with open(SENSORS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except:
        return {}

def save_sensors(data):
    try:
        with open(SENSORS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print("[ERROR] save_sensors:", e)

# auth decorators
def login_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if "username" not in session:
            return redirect(url_for("login"))
        return f(*args, **kwargs)
    return wrapper

def admin_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if session.get("role") != "admin":
            return "אין לך גישה לדף זה", 403
        return f(*args, **kwargs)
    return wrapper

# routes
@app.route("/")
@login_required
def index():
    username = session["username"]
    devices = load_devices(username)
    return render_template("index.html", devices=devices, username=username)

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        users = load_users()
        if username in users and users[username]["password"] == password:
            session["username"] = username
            session["role"] = users[username].get("role", "user")
            return redirect(url_for("index"))
        return render_template("login.html", error="שם משתמש או סיסמה שגויים")
    return render_template("login.html")

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.route("/admin")
@login_required
@admin_required
def admin_panel():
    users = load_users()
    return render_template("admin.html", users=users)

# admin API endpoints
@app.route("/admin/add_user", methods=["POST"])
@login_required
@admin_required
def add_user():
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    role = request.form.get("role", "user")

    if not username or not password:
        return jsonify(success=False, message="יש להזין שם משתמש וסיסמה")

    try:
        db = get_db()
        c = db.cursor()
        c.execute(
            "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
            (username, password, role)
        )
        db.commit()
        db.close()

        save_devices(username, DEFAULT_DEVICES)
        return jsonify(success=True)

    except:
        return jsonify(success=False, message="משתמש כבר קיים")

@app.route("/admin/delete_user", methods=["POST"])
@login_required
@admin_required
def delete_user():
    username = request.form.get("username")

    if username == "admin":
        return jsonify(success=False, message="אי אפשר למחוק את האדמין")

    db = get_db()
    c = db.cursor()

    c.execute("DELETE FROM users WHERE username=?", (username,))
    c.execute("DELETE FROM devices WHERE username=?", (username,))

    db.commit()
    db.close()

    return jsonify(success=True)

@app.route("/admin/change_password", methods=["POST"])
@login_required
@admin_required
def change_password():
    username = request.form.get("username")
    new_pw = request.form.get("password")

    db = get_db()
    c = db.cursor()
    c.execute(
        "UPDATE users SET password=? WHERE username=?",
        (new_pw, username)
    )
    db.commit()
    db.close()

    return jsonify(success=True)

@app.route("/admin/change_role", methods=["POST"])
@login_required
@admin_required
def change_role():
    username = request.form.get("username")
    role = request.form.get("role", "user")

    db = get_db()
    c = db.cursor()
    c.execute(
        "UPDATE users SET role=? WHERE username=?",
        (role, username)
    )
    db.commit()
    db.close()

    return jsonify(success=True)

# device APIs
@app.route("/api/get_status")
@login_required
def get_status():
    username = session["username"]
    return jsonify(load_devices(username))

@app.route("/api/userinfo")
@login_required
def api_userinfo():
    return jsonify({"username": session.get("username"), "is_admin": session.get("role") == "admin"})

@app.route("/api/systems")
@login_required
@admin_required
def api_systems():
    users = load_users()
    return jsonify(list(users.keys()))

@app.route("/api/toggle", methods=["POST"])
@app.route("/api/toggle/<int:device_id>", methods=["POST"])
@login_required
def toggle(device_id=None):
    username = session["username"]
    data = request.get_json(silent=True) or {}
    if device_id is None:
        device_id = data.get("id")
    try:
        device_id = int(device_id)
    except Exception:
        return jsonify(success=False, message="invalid id"), 400
    devices = load_devices(username)
    for d in devices:
        if d["id"] == device_id:
            d["state"] = not d["state"]
            d["manual_override"] = True
            save_devices(username, devices)
            print(f"[MANUAL] user={username} device={device_id} -> state={d['state']}")
            return jsonify(success=True, id=device_id, state=d["state"])
    return jsonify(success=False, message="מכשיר לא נמצא")

@app.route("/api/rename/<int:device_id>", methods=["POST"])
@login_required
def rename_device(device_id):
    username = session["username"]
    data = request.get_json(silent=True) or {}
    new_name = data.get("name")
    if not new_name:
        return jsonify(success=False, message="No name provided"), 400
    devices = load_devices(username)
    for d in devices:
        if d["id"] == device_id:
            d["name"] = new_name
            save_devices(username, devices)
            return jsonify(success=True, id=device_id, name=new_name)
    return jsonify(success=False, message="מכשיר לא נמצא"), 404

@app.route("/api/add_device", methods=["POST"])
@login_required
def api_add_device():
    username = session["username"]
    data = request.get_json(silent=True) or {}
    name = data.get("name") or "קונטקטור חדש"
    devices = load_devices(username)
    max_id = max([d["id"] for d in devices], default=0)
    new_id = max_id + 1
    new_dev = {"id": new_id, "name": name, "state": False, "schedule": None, "manual_override": False}
    devices.append(new_dev)
    save_devices(username, devices)
    print(f"[DEVICE ADD] user={username} device={new_id} name={name}")
    return jsonify(success=True, device=new_dev)

@app.route("/api/schedule/<int:device_id>", methods=["POST"])
@login_required
def save_schedule(device_id):
    username = session["username"]
    data = request.get_json(silent=True)
    devices = load_devices(username)
    for d in devices:
        if d["id"] == device_id:
            d["schedule"] = data
            if data:
                d["manual_override"] = False
            save_devices(username, devices)
            print(f"[SCHEDULE SAVE] user={username} device={device_id} schedule={data}")
            return jsonify(success=True)
    return jsonify(success=False, message="מכשיר לא נמצא")

@app.route("/api/get_schedules", methods=["GET"])
@login_required
def get_schedules():
    username = session["username"]
    devices = load_devices(username)
    schedules = {d["id"]: d.get("schedule", {}) for d in devices}
    return jsonify(schedules)

@app.route("/api/settings", methods=["GET", "POST"])
def get_or_save_settings():
    if request.method == "GET":
        return jsonify(load_settings())
    data = request.get_json(silent=True) or {}
    save_settings(data)
    return jsonify({"status": "ok"})

@app.route("/api/cities")
@login_required
def api_cities():
    try:
        if os.path.exists(CITIES_FILE):
            with open(CITIES_FILE, "r", encoding="utf-8") as f:
                cities = json.load(f)
            return jsonify(cities)
    except Exception as e:
        print("[ERROR] api_cities:", e)
    return jsonify([])

# sensors
@app.route("/api/sensors", methods=["GET", "POST"])
@login_required
def api_sensors():
    if request.method == "GET":
        return jsonify(load_sensors())
    data = request.get_json(silent=True) or {}
    s = load_sensors()
    s.update(data)
    save_sensors(s)
    return jsonify({"status": "ok", "sensors": s})

# scheduler loop
use_astral = False
try:
    from astral import LocationInfo
    from astral.sun import sun
    use_astral = True
except Exception as e:
    print("[WARN] astral not available. smart schedules disabled until pip install astral")

def python_weekday_to_js_day(py_weekday):
    return (py_weekday + 1) % 7

def in_month_range(today_month, months):
    # months: list of 1-12 ints
    if not months:
        return True
    return today_month in months

def scheduler_loop():
    print("Scheduler started (checking schedules every 1s)")
    while True:
        now = datetime.now().astimezone()
        sensors = load_sensors()

        users = load_users()
        for username in users.keys():
            devices = load_devices(username)
            changed = False

            for d in devices:
                sched = d.get("schedule")
                if not sched:
                    continue

                if d.get("manual_override"):
                    continue

                mode = sched.get("mode", "fixed")

                days = sched.get("days", []) or []
                js_today = python_weekday_to_js_day(now.weekday())
                if days and (js_today not in days):
                    continue

                months = sched.get("months", []) or []
                if months and not in_month_range(now.month, months):
                    continue

                try:
                    if mode == "fixed":
                        start = sched.get("start")
                        end = sched.get("end")
                        if not start or not end:
                            continue

                        s_h, s_m = map(int, start.split(":"))
                        e_h, e_m = map(int, end.split(":"))
                        start_dt = now.replace(hour=s_h, minute=s_m, second=0, microsecond=0)
                        end_dt = now.replace(hour=e_h, minute=e_m, second=0, microsecond=0)

                        if start_dt <= end_dt:
                            should_be_on = start_dt <= now <= end_dt
                        else:
                            should_be_on = not (end_dt < now < start_dt)

                        if d["state"] != should_be_on:
                            d["state"] = bool(should_be_on)
                            changed = True

                    elif mode == "advanced":
                        sensor = sched.get("sensor")
                        on_below = sched.get("on_below")
                        off_above = sched.get("off_above")
                        current = sensors.get(sensor) if sensor else None
                        if current is None:
                            continue

                        should_be_on = d["state"]
                        if on_below is not None and current <= on_below:
                            should_be_on = True
                        if off_above is not None and current >= off_above:
                            should_be_on = False

                        if d["state"] != should_be_on:
                            d["state"] = bool(should_be_on)
                            changed = True

                except Exception as e:
                    print("[ERROR] scheduler:", e)

            if changed:
                save_devices(username, devices)

        time.sleep(1)
# ==============================
# 📦 פונקציות נוספות לניהול קונטקטורים
# ==============================

@app.route("/api/reset_manual/<int:device_id>", methods=["POST"])
@login_required
def reset_manual(device_id):
    """
    איפוס מצב 'שליטה ידנית' עבור קונטקטור מסוים
    """
    username = session["username"]
    devices = load_devices(username)
    for d in devices:
        if d["id"] == device_id:
            d["manual_override"] = False
            save_devices(username, devices)
            print(f"[RESET MANUAL] user={username} device={device_id}")
            return jsonify(success=True)
    return jsonify(success=False, message="קונטקטור לא נמצא"), 404

@app.route("/api/get_user_system/<username>")
@login_required
@admin_required
def get_user_system(username):
    devices = load_devices(username)
    return jsonify(devices)

@app.route("/api/add_contact/<username>", methods=["POST"])
@login_required
@admin_required
def add_contact(username):
    devices = load_devices(username)

    req = request.get_json() or {}
    name = req.get("name", "קונטקטור חדש")

    max_id = max([d["id"] for d in devices], default=0)
    new_id = max_id + 1

    new_dev = {
        "id": new_id,
        "name": name,
        "state": False,
        "schedule": None,
        "manual_override": False
    }

    devices.append(new_dev)
    save_devices(username, devices)

    return jsonify(success=True, device=new_dev)

@app.route("/api/admin_delete_device/<username>/<int:device_id>", methods=["DELETE"])
@login_required
@admin_required
def admin_delete_device(username, device_id):

    # טען את המערכת הרצויה
    devices = load_devices(username)

    # מצא את הקונטקטור
    new_list = [d for d in devices if d.get("id") != device_id]

    if len(new_list) == len(devices):
        return jsonify(success=False, message="קונטקטור לא נמצא")

    # שמירה חזרה
    save_devices(username, new_list)

    return jsonify(success=True)

@app.route("/api/rows")
@login_required
def api_rows():
    username = session["username"]
    return jsonify(load_rows(username))

@app.route("/api/add_row/<username>", methods=["POST"])
@login_required
@admin_required
def add_row(username):
    data = request.get_json() or {}
    title = data.get("title", "שורה חדשה")

    db = get_db()
    c = db.cursor()

    c.execute(
        "SELECT COALESCE(MAX(sort_order), 0) FROM rows WHERE username=?",
        (username,)
    )
    order = c.fetchone()[0] + 1

    c.execute("""
        INSERT INTO rows (username, title, is_open, sort_order)
        VALUES (?, ?, ?, ?)
    """, (username, title, 0, order))

    db.commit()
    db.close()

    return jsonify(success=True)

@app.route("/api/get_rows/<username>")
@login_required
@admin_required
def get_rows_for_user(username):
    return jsonify(load_rows(username))

@app.route("/api/delete_row/<int:row_id>", methods=["DELETE"])
def delete_row(row_id):
    db = get_db()
    db.execute(
        "DELETE FROM rows WHERE id = ?",
        (row_id,)
    )
    db.commit()
    return jsonify({"success": True})

@app.route("/api/row_items/<int:row_id>")
@login_required
def get_row_items(row_id):
    db = get_db()
    c = db.cursor()
    c.execute("""
        SELECT id, title
        FROM row_items
        WHERE row_id=?
        ORDER BY sort_order ASC
    """, (row_id,))
    items = [{"id": r[0], "title": r[1]} for r in c.fetchall()]
    db.close()
    return jsonify(items)

@app.route("/api/add_row_item/<int:row_id>", methods=["POST"])
@login_required
@admin_required
def add_row_item(row_id):
    data = request.get_json() or {}
    title = data.get("title", "תת־שורה חדשה")

    db = get_db()
    c = db.cursor()
    c.execute("""
        INSERT INTO row_items (row_id, title)
        VALUES (?, ?)
    """, (row_id, title))
    db.commit()
    db.close()

    return jsonify(success=True)

@app.route("/api/delete_row_item/<int:item_id>", methods=["DELETE"])
def delete_row_item(item_id):
    db = get_db()

    db.execute(
        "DELETE FROM row_items WHERE id = ?",
        (item_id,)
    )
    db.commit()

    return jsonify({"success": True})

@app.route("/api/rename_row/<int:row_id>", methods=["POST"])
@login_required
@admin_required
def rename_row(row_id):
    data = request.get_json() or {}
    title = data.get("title")

    if not title:
        return jsonify(success=False, message="Missing title"), 400

    db = get_db()
    c = db.cursor()

    c.execute(
        "UPDATE rows SET title=? WHERE id=?",
        (title, row_id)
    )

    if c.rowcount == 0:
        db.close()
        return jsonify(success=False, message="Row not found"), 404

    db.commit()
    db.close()

    return jsonify(success=True)

@app.route("/api/rename_row_item/<int:item_id>", methods=["POST"])
@login_required
@admin_required
def rename_row_item(item_id):
    data = request.get_json() or {}
    title = data.get("title")

    if not title:
        return jsonify(success=False, message="Missing title"), 400

    db = get_db()
    c = db.cursor()

    c.execute(
        "UPDATE row_items SET title=? WHERE id=?",
        (title, item_id)
    )

    if c.rowcount == 0:
        db.close()
        return jsonify(success=False, message="Item not found"), 404

    db.commit()
    db.close()

    return jsonify(success=True)

if __name__ == "__main__":
    threading.Thread(target=scheduler_loop, daemon=True).start()
    print("✅ Flask רץ על פורט 5000")
    app.run(debug=True, port=5000)
