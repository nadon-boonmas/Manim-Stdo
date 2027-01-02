import sqlite3
import threading
from pathlib import Path
from typing import Any, Iterable, Optional


class PersistentStore:
    def __init__(self, database_path: Path) -> None:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        self.database_path = database_path
        self._local = threading.local()
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = getattr(self._local, "connection", None)
        if connection is None:
            connection = sqlite3.connect(
                self.database_path,
                timeout=30,
                isolation_level=None,
                check_same_thread=False,
            )
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("PRAGMA busy_timeout=30000")
            self._local.connection = connection
        return connection

    def _initialize(self) -> None:
        connection = self._connect()
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                owner_sub TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                main_file TEXT NOT NULL DEFAULT 'main.py',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS project_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id TEXT NOT NULL,
                relative_path TEXT NOT NULL,
                content TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(project_id, relative_path),
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS assets (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                relative_path TEXT NOT NULL,
                size INTEGER NOT NULL,
                mime_type TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(project_id, relative_path),
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS render_jobs (
                job_id TEXT PRIMARY KEY,
                owner_sub TEXT NOT NULL,
                project_id TEXT,
                main_file TEXT NOT NULL,
                scene_name TEXT NOT NULL,
                code TEXT NOT NULL,
                quality TEXT NOT NULL,
                output_format TEXT NOT NULL,
                status TEXT NOT NULL,
                queue_position INTEGER NOT NULL DEFAULT 0,
                progress_percent INTEGER NOT NULL DEFAULT 0,
                estimated_animation_count INTEGER NOT NULL DEFAULT 0,
                elapsed_seconds REAL,
                created_at REAL NOT NULL,
                started_at REAL,
                finished_at REAL,
                expires_at REAL,
                output_path TEXT,
                error TEXT,
                logs TEXT NOT NULL DEFAULT '',
                worker_id TEXT,
                updated_at REAL NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_render_jobs_owner
                ON render_jobs(owner_sub, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_render_jobs_project
                ON render_jobs(project_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_render_jobs_status
                ON render_jobs(status);
            """
        )

    def execute(self, sql: str, parameters: Iterable[Any] = ()) -> sqlite3.Cursor:
        return self._connect().execute(sql, tuple(parameters))

    def executemany(self, sql: str, rows: Iterable[Iterable[Any]]) -> sqlite3.Cursor:
        return self._connect().executemany(sql, rows)

    def fetchone(self, sql: str, parameters: Iterable[Any] = ()) -> Optional[sqlite3.Row]:
        return self._connect().execute(sql, tuple(parameters)).fetchone()

    def fetchall(self, sql: str, parameters: Iterable[Any] = ()) -> list[sqlite3.Row]:
        return self._connect().execute(sql, tuple(parameters)).fetchall()

    def close(self) -> None:
        connection = getattr(self._local, "connection", None)
        if connection is not None:
            connection.close()
            del self._local.connection
