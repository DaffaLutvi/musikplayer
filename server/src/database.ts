import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface TrackRow {
  id: number
  file_path: string
  title: string
  artist: string
  album: string | null
  duration: number
  track_no: number | null
  year: number | null
  cover_path: string | null
  file_mtime: number
  created_at: string
}

function migrate(database: Database.Database): void {
  const currentVersion = Number(database.pragma('user_version', { simple: true }))
  if (!Number.isSafeInteger(currentVersion) || currentVersion < 0) {
    throw new Error('Versi migrasi database tidak valid.')
  }
  if (currentVersion > 1) {
    throw new Error(`Database menggunakan versi migrasi yang tidak didukung: ${currentVersion}.`)
  }
  if (currentVersion === 1) return

  const migration = database.transaction(() => {
    database.exec(`
      CREATE TABLE tracks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        album TEXT,
        duration REAL NOT NULL DEFAULT 0,
        track_no INTEGER,
        year INTEGER,
        cover_path TEXT,
        file_mtime REAL NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE playlists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE playlist_tracks (
        playlist_id INTEGER NOT NULL,
        track_id INTEGER NOT NULL,
        position INTEGER NOT NULL,
        PRIMARY KEY (playlist_id, track_id),
        FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
      );

      CREATE TABLE liked_tracks (
        track_id INTEGER PRIMARY KEY,
        liked_at TEXT NOT NULL,
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
      );

      CREATE INDEX tracks_title_idx ON tracks(title);
      CREATE INDEX tracks_artist_idx ON tracks(artist);
      CREATE INDEX tracks_album_idx ON tracks(album);
      CREATE INDEX playlist_tracks_position_idx ON playlist_tracks(playlist_id, position);
    `)
    database.pragma('user_version = 1')
  })

  migration()
}

export function openDatabase(databasePath: string): Database.Database {
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(databasePath), { recursive: true })
  }

  const database = new Database(databasePath)
  database.pragma('foreign_keys = ON')
  database.pragma('journal_mode = WAL')
  migrate(database)
  return database
}
