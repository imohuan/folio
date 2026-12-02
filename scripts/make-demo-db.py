"""Create a small SQLite database for the demo shelf."""

import sqlite3
from pathlib import Path

out = Path(__file__).resolve().parent.parent / "demo" / "data" / "reading.db"
out.parent.mkdir(parents=True, exist_ok=True)
if out.exists():
    out.unlink()

db = sqlite3.connect(out)
db.executescript(
    """
    CREATE TABLE books (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      minutes INTEGER,
      status TEXT
    );
    CREATE TABLE notes (
      id INTEGER PRIMARY KEY,
      book_id INTEGER,
      body TEXT,
      created_at TEXT
    );
    CREATE TABLE tags (
      id INTEGER PRIMARY KEY,
      name TEXT UNIQUE
    );
    """
)
db.executemany(
    "INSERT INTO books (title, format, minutes, status) VALUES (?, ?, ?, ?)",
    [
        ("把文件夹读成一本书", "markdown", 6, "done"),
        ("快速上手", "markdown", 4, "done"),
        ("查看器插件指南", "markdown", 9, "reading"),
        ("项目结构与发布", "markdown", 5, "next"),
        ("主题切换小工具", "javascript", 3, "done"),
        ("目录扫描脚本", "python", 7, "next"),
    ],
)
db.executemany(
    "INSERT INTO notes (book_id, body, created_at) VALUES (?, ?, ?)",
    [
        (1, "目录树先文件夹后文件，按自然顺序排列。", "2026-12-02 09:20"),
        (2, "支持拖放整个文件夹。", "2026-12-01 16:10"),
        (3, "插件返回一个清理函数。", "2026-12-02 08:05"),
        (5, "Monaco 只在打开代码时载入。", "2026-11-30 14:22"),
    ],
)
db.executemany("INSERT INTO tags (name) VALUES (?)", [("local-first",), ("reading",), ("plugin",)])
db.commit()
db.close()
print("wrote", out, out.stat().st_size, "bytes")
