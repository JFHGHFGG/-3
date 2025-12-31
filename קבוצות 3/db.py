import sqlite3
import os

DB_FILE = os.path.join(os.path.dirname(__file__), "users.db")

def get_db():
    return sqlite3.connect(DB_FILE)

def init_db():
    db = get_db()
    c = db.cursor()

    c.execute("""
        CREATE TABLE IF NOT EXISTS users (
            username TEXT PRIMARY KEY,
            password TEXT,
            role TEXT
        )
    """)

    c.execute("""
        CREATE TABLE IF NOT EXISTS devices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            name TEXT,
            state INTEGER,
            schedule TEXT,
            manual_override INTEGER
        )
    """)

    c.execute("""
        CREATE TABLE IF NOT EXISTS rows (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            title TEXT NOT NULL,
            is_open INTEGER DEFAULT 0,
            sort_order INTEGER DEFAULT 0
        )
    """)

    c.execute("""
        CREATE TABLE IF NOT EXISTS row_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            row_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            sort_order INTEGER DEFAULT 0,
            FOREIGN KEY (row_id) REFERENCES rows(id)
        )
    """)

    db.commit()
    db.close()
