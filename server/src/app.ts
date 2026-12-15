import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import express, { type ErrorRequestHandler } from 'express'
import Database from 'better-sqlite3'
import type { TrackRow } from './database.js'
import { ScanInProgressError, type ScanResult } from './library/scanner.js'
import { parseByteRange } from './range.js'

interface AppOptions {
  database: Database.Database
  musicDirectory: string | undefined
  cacheDirectory: string
  scanLibrary: () => Promise<ScanResult>
}

interface TrackResponse {
  id: number
  title: string
  artist: string
  album: string | null
  duration: number
  track_no: number | null
  year: number | null
  cover_url: string | null
  is_liked: boolean
}

interface TrackWithLike extends TrackRow {
  is_liked: number
}

interface PlaylistResponse {
  id: number
  name: string
  description: string
  created_at: string
  updated_at: string
  track_count: number
}

interface SortOption {
  column: string
  text: boolean
}

class ApiError extends Error {
  statusCode: number
  code: string

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
  }
}

const sortOptions: Record<string, SortOption> = {
  title: { column: 'title', text: true },
  artist: { column: 'artist', text: true },
  album: { column: 'album', text: true },
  duration: { column: 'duration', text: false },
  year: { column: 'year', text: false },
}

const audioContentTypes: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
}

const imageContentTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

function getSingleQueryValue(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_QUERY', `Parameter ${name} harus berupa satu nilai teks.`)
  }
  return value
}

function parseIntegerQuery(
  value: string | undefined,
  name: string,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined) return defaultValue
  if (!/^\d+$/.test(value)) {
    throw new ApiError(400, 'INVALID_QUERY', `Parameter ${name} harus berupa angka bulat.`)
  }

  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) {
    throw new ApiError(
      400,
      'INVALID_QUERY',
      `Parameter ${name} harus berada antara ${minimum} dan ${maximum}.`,
    )
  }
  return number
}

function parseTrackId(value: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new ApiError(400, 'INVALID_TRACK_ID', 'ID lagu tidak valid.')
  }

  const id = Number(value)
  if (!Number.isSafeInteger(id)) {
    throw new ApiError(400, 'INVALID_TRACK_ID', 'ID lagu tidak valid.')
  }
  return id
}

function parsePlaylistId(value: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new ApiError(400, 'INVALID_PLAYLIST_ID', 'ID playlist tidak valid.')
  }

  const id = Number(value)
  if (!Number.isSafeInteger(id)) {
    throw new ApiError(400, 'INVALID_PLAYLIST_ID', 'ID playlist tidak valid.')
  }
  return id
}

function getObjectBody(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiError(400, 'INVALID_BODY', 'Isi permintaan harus berupa objek JSON.')
  }
  return value as Record<string, unknown>
}

function validateBodyKeys(body: Record<string, unknown>, allowedKeys: string[]): void {
  const unexpectedKey = Object.keys(body).find((key) => !allowedKeys.includes(key))
  if (unexpectedKey) {
    throw new ApiError(400, 'INVALID_BODY', `Properti ${unexpectedKey} tidak didukung.`)
  }
}

function parsePlaylistName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_PLAYLIST_NAME', 'Nama playlist harus berupa teks.')
  }
  const name = value.trim()
  if (name.length === 0 || name.length > 100) {
    throw new ApiError(400, 'INVALID_PLAYLIST_NAME', 'Nama playlist harus berisi 1 sampai 100 karakter.')
  }
  return name
}

function parsePlaylistDescription(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500) {
    throw new ApiError(
      400,
      'INVALID_PLAYLIST_DESCRIPTION',
      'Deskripsi playlist harus berupa teks maksimal 500 karakter.',
    )
  }
  return value.trim()
}

function parseTrackIdBody(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new ApiError(400, 'INVALID_TRACK_ID', 'ID lagu tidak valid.')
  }
  return value
}

function parseTrackOrder(value: unknown): number[] {
  if (
    !Array.isArray(value) ||
    value.length > 10_000 ||
    !value.every((id) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0) ||
    new Set(value).size !== value.length
  ) {
    throw new ApiError(400, 'INVALID_TRACK_ORDER', 'Urutan lagu tidak valid.')
  }
  return value as number[]
}

function getTrack(database: Database.Database, id: number): TrackWithLike {
  const track = database.prepare(`
    SELECT tracks.*,
      EXISTS (SELECT 1 FROM liked_tracks WHERE liked_tracks.track_id = tracks.id) AS is_liked
    FROM tracks
    WHERE tracks.id = ?
  `).get(id) as TrackWithLike | undefined
  if (!track) throw new ApiError(404, 'TRACK_NOT_FOUND', 'Lagu tidak ditemukan.')
  return track
}

function toTrackResponse(track: TrackRow & { is_liked?: number }): TrackResponse {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    track_no: track.track_no,
    year: track.year,
    cover_url: track.cover_path ? `/api/tracks/${track.id}/cover` : null,
    is_liked: track.is_liked === 1,
  }
}

function getPlaylist(database: Database.Database, id: number): PlaylistResponse {
  const playlist = database.prepare(`
    SELECT playlists.*,
      (SELECT COUNT(*) FROM playlist_tracks WHERE playlist_tracks.playlist_id = playlists.id)
        AS track_count
    FROM playlists
    WHERE playlists.id = ?
  `).get(id) as PlaylistResponse | undefined
  if (!playlist) throw new ApiError(404, 'PLAYLIST_NOT_FOUND', 'Playlist tidak ditemukan.')
  return playlist
}

function getPlaylistTracks(database: Database.Database, id: number): TrackResponse[] {
  const tracks = database.prepare(`
    SELECT tracks.*,
      EXISTS (SELECT 1 FROM liked_tracks WHERE liked_tracks.track_id = tracks.id) AS is_liked
    FROM playlist_tracks
    JOIN tracks ON tracks.id = playlist_tracks.track_id
    WHERE playlist_tracks.playlist_id = ?
    ORDER BY playlist_tracks.position ASC, tracks.id ASC
  `).all(id) as TrackWithLike[]
  return tracks.map(toTrackResponse)
}

function bodyParserError(error: unknown): ApiError | null {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('type' in error) ||
    typeof error.type !== 'string'
  ) {
    return null
  }
  if (error.type === 'entity.parse.failed') {
    return new ApiError(400, 'INVALID_JSON', 'Isi permintaan bukan JSON yang valid.')
  }
  if (error.type === 'entity.too.large') {
    return new ApiError(413, 'BODY_TOO_LARGE', 'Isi permintaan terlalu besar.')
  }
  return null
}

function isWithinDirectory(directory: string, target: string): boolean {
  const relativePath = relative(directory, target)
  return relativePath !== '' &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

async function resolveFileWithinDirectory(directory: string, filePath: string): Promise<string> {
  try {
    const [realDirectory, realFile] = await Promise.all([
      realpath(resolve(directory)),
      realpath(resolve(filePath)),
    ])
    if (!isWithinDirectory(realDirectory, realFile)) {
      throw new ApiError(404, 'FILE_NOT_FOUND', 'Berkas tidak ditemukan.')
    }

    const fileStats = await stat(realFile)
    if (!fileStats.isFile()) {
      throw new ApiError(404, 'FILE_NOT_FOUND', 'Berkas tidak ditemukan.')
    }
    return realFile
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (isMissingFile(error)) throw new ApiError(404, 'FILE_NOT_FOUND', 'Berkas tidak ditemukan.')
    throw error
  }
}

function sendFileStream(
  filePath: string,
  response: express.Response,
  next: express.NextFunction,
  start?: number,
  end?: number,
): void {
  const stream = createReadStream(filePath, start === undefined ? undefined : { start, end })
  stream.on('error', (error: Error) => {
    if (response.headersSent) {
      response.destroy(error)
    } else {
      next(error)
    }
  })
  stream.pipe(response)
}

export function createApp(options: AppOptions): express.Express {
  const app = express()
  app.use(express.json({ limit: '256kb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  app.post('/api/library/scan', async (_request, response) => {
    if (!options.musicDirectory) {
      throw new ApiError(400, 'MUSIC_DIR_REQUIRED', 'Atur MUSIC_DIR di server/.env sebelum memindai.')
    }
    try {
      response.json(await options.scanLibrary())
    } catch (error) {
      if (error instanceof ScanInProgressError) {
        throw new ApiError(409, 'SCAN_IN_PROGRESS', error.message)
      }
      throw error
    }
  })

  app.get('/api/tracks', (request, response) => {
    const rawQuery = getSingleQueryValue(request.query.query, 'query')
    const query = rawQuery?.trim() ?? ''
    if (query.length > 200) {
      throw new ApiError(400, 'INVALID_QUERY', 'Parameter query tidak boleh lebih dari 200 karakter.')
    }

    const limit = parseIntegerQuery(
      getSingleQueryValue(request.query.limit, 'limit'),
      'limit',
      50,
      1,
      100,
    )
    const offset = parseIntegerQuery(
      getSingleQueryValue(request.query.offset, 'offset'),
      'offset',
      0,
      0,
      2_147_483_647,
    )
    const requestedSort = getSingleQueryValue(request.query.sort, 'sort') ?? 'title'
    const sort = sortOptions[requestedSort]
    if (!sort) {
      throw new ApiError(400, 'INVALID_SORT', 'Sort harus berupa title, artist, album, duration, atau year.')
    }

    const where = query
      ? "WHERE tracks.title LIKE ? ESCAPE '!' OR tracks.artist LIKE ? ESCAPE '!' OR tracks.album LIKE ? ESCAPE '!'"
      : ''
    const orderBy = sort.text
      ? `${sort.column} COLLATE NOCASE ASC, id ASC`
      : `${sort.column} ASC, id ASC`
    const pattern = `%${query.replace(/[!%_]/g, '!$&')}%`
    const tracks = query
      ? options.database
        .prepare(`
          SELECT tracks.*,
            EXISTS (SELECT 1 FROM liked_tracks WHERE liked_tracks.track_id = tracks.id) AS is_liked
          FROM tracks ${where}
          ORDER BY ${orderBy} LIMIT ? OFFSET ?
        `)
        .all(pattern, pattern, pattern, limit, offset) as TrackWithLike[]
      : options.database
        .prepare(`
          SELECT tracks.*,
            EXISTS (SELECT 1 FROM liked_tracks WHERE liked_tracks.track_id = tracks.id) AS is_liked
          FROM tracks ORDER BY ${orderBy} LIMIT ? OFFSET ?
        `)
        .all(limit, offset) as TrackWithLike[]
    const count = query
      ? options.database
        .prepare(`SELECT COUNT(*) AS total FROM tracks ${where}`)
        .get(pattern, pattern, pattern) as { total: number }
      : options.database
        .prepare('SELECT COUNT(*) AS total FROM tracks')
        .get() as { total: number }

    response.json({
      tracks: tracks.map(toTrackResponse),
      total: count.total,
      limit,
      offset,
    })
  })

  app.get('/api/tracks/liked', (request, response) => {
    const limit = parseIntegerQuery(
      getSingleQueryValue(request.query.limit, 'limit'),
      'limit',
      50,
      1,
      100,
    )
    const offset = parseIntegerQuery(
      getSingleQueryValue(request.query.offset, 'offset'),
      'offset',
      0,
      0,
      2_147_483_647,
    )
    const tracks = options.database.prepare(`
      SELECT tracks.*, 1 AS is_liked
      FROM liked_tracks
      JOIN tracks ON tracks.id = liked_tracks.track_id
      ORDER BY liked_tracks.liked_at DESC, tracks.id DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset) as TrackWithLike[]
    const count = options.database
      .prepare('SELECT COUNT(*) AS total FROM liked_tracks')
      .get() as { total: number }
    response.json({
      tracks: tracks.map(toTrackResponse),
      total: count.total,
      limit,
      offset,
    })
  })

  app.put('/api/tracks/:id/like', (request, response) => {
    const id = parseTrackId(request.params.id)
    getTrack(options.database, id)
    options.database.prepare(`
      INSERT OR IGNORE INTO liked_tracks (track_id, liked_at) VALUES (?, ?)
    `).run(id, new Date().toISOString())
    response.json({ is_liked: true })
  })

  app.delete('/api/tracks/:id/like', (request, response) => {
    const id = parseTrackId(request.params.id)
    getTrack(options.database, id)
    options.database.prepare('DELETE FROM liked_tracks WHERE track_id = ?').run(id)
    response.json({ is_liked: false })
  })

  app.get('/api/tracks/:id', (request, response) => {
    const track = getTrack(options.database, parseTrackId(request.params.id))
    response.json(toTrackResponse(track))
  })

  app.get('/api/playlists', (_request, response) => {
    const playlists = options.database.prepare(`
      SELECT playlists.*,
        (SELECT COUNT(*) FROM playlist_tracks WHERE playlist_tracks.playlist_id = playlists.id)
          AS track_count
      FROM playlists
      ORDER BY playlists.name COLLATE NOCASE ASC, playlists.id ASC
    `).all() as PlaylistResponse[]
    response.json({ playlists })
  })

  app.post('/api/playlists', (request, response) => {
    const body = getObjectBody(request.body)
    validateBodyKeys(body, ['name', 'description'])
    const name = parsePlaylistName(body.name)
    const description = body.description === undefined
      ? ''
      : parsePlaylistDescription(body.description)
    const now = new Date().toISOString()
    const result = options.database.prepare(`
      INSERT INTO playlists (name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(name, description, now, now)
    response.status(201).json({
      playlist: getPlaylist(options.database, Number(result.lastInsertRowid)),
    })
  })

  app.get('/api/playlists/:id', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    const playlist = getPlaylist(options.database, id)
    const tracks = getPlaylistTracks(options.database, id)
    response.json({ playlist, tracks, total: tracks.length })
  })

  app.patch('/api/playlists/:id', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    const playlist = getPlaylist(options.database, id)
    const body = getObjectBody(request.body)
    validateBodyKeys(body, ['name', 'description'])
    if (Object.keys(body).length === 0) {
      throw new ApiError(400, 'INVALID_BODY', 'Berikan nama atau deskripsi playlist.')
    }
    const name = body.name === undefined ? playlist.name : parsePlaylistName(body.name)
    const description = body.description === undefined
      ? playlist.description
      : parsePlaylistDescription(body.description)
    options.database.prepare(`
      UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ?
    `).run(name, description, new Date().toISOString(), id)
    response.json({ playlist: getPlaylist(options.database, id) })
  })

  app.delete('/api/playlists/:id', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    getPlaylist(options.database, id)
    options.database.prepare('DELETE FROM playlists WHERE id = ?').run(id)
    response.json({ deleted: true })
  })

  app.post('/api/playlists/:id/tracks', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    getPlaylist(options.database, id)
    const body = getObjectBody(request.body)
    validateBodyKeys(body, ['track_id'])
    const trackId = parseTrackIdBody(body.track_id)
    getTrack(options.database, trackId)

    const addTrack = options.database.transaction(() => {
      const existing = options.database.prepare(`
        SELECT 1 FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?
      `).get(id, trackId)
      if (existing) return false
      const nextPosition = options.database.prepare(`
        SELECT COALESCE(MAX(position) + 1, 0) AS position
        FROM playlist_tracks WHERE playlist_id = ?
      `).get(id) as { position: number }
      options.database.prepare(`
        INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)
      `).run(id, trackId, nextPosition.position)
      options.database.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), id)
      return true
    })
    const added = addTrack()
    response.status(added ? 201 : 200).json({ added })
  })

  app.delete('/api/playlists/:id/tracks/:trackId', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    const trackId = parseTrackId(request.params.trackId)
    getPlaylist(options.database, id)
    const removeTrack = options.database.transaction(() => {
      const row = options.database.prepare(`
        SELECT position FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?
      `).get(id, trackId) as { position: number } | undefined
      if (!row) throw new ApiError(404, 'PLAYLIST_TRACK_NOT_FOUND', 'Lagu tidak ada di playlist.')
      options.database.prepare(`
        DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?
      `).run(id, trackId)
      options.database.prepare(`
        UPDATE playlist_tracks SET position = position - 1
        WHERE playlist_id = ? AND position > ?
      `).run(id, row.position)
      options.database.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), id)
    })
    removeTrack()
    response.json({ removed: true })
  })

  app.put('/api/playlists/:id/tracks/order', (request, response) => {
    const id = parsePlaylistId(request.params.id)
    getPlaylist(options.database, id)
    const body = getObjectBody(request.body)
    validateBodyKeys(body, ['track_ids'])
    const trackIds = parseTrackOrder(body.track_ids)
    const reorderTracks = options.database.transaction(() => {
      const currentIds = options.database.prepare(`
        SELECT track_id FROM playlist_tracks
        WHERE playlist_id = ? ORDER BY position ASC, track_id ASC
      `).all(id).map((row) => (row as { track_id: number }).track_id)
      const currentIdSet = new Set(currentIds)
      if (
        trackIds.length !== currentIds.length ||
        trackIds.some((trackId) => !currentIdSet.has(trackId))
      ) {
        throw new ApiError(
          400,
          'INVALID_TRACK_ORDER',
          'Urutan harus memuat setiap lagu di playlist tepat satu kali.',
        )
      }

      const updatePosition = options.database.prepare(`
        UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?
      `)
      trackIds.forEach((trackId, position) => updatePosition.run(position, id, trackId))
      options.database.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), id)
    })
    reorderTracks()
    response.json({ track_ids: trackIds })
  })

  app.get('/api/tracks/:id/stream', async (request, response, next) => {
    if (!options.musicDirectory) {
      throw new ApiError(503, 'MUSIC_DIR_REQUIRED', 'Folder musik belum dikonfigurasi.')
    }
    const track = getTrack(options.database, parseTrackId(request.params.id))
    const filePath = await resolveFileWithinDirectory(options.musicDirectory, track.file_path)
    const fileStats = await stat(filePath)
    const contentType = audioContentTypes[extname(filePath).toLowerCase()]
    if (!contentType) {
      throw new ApiError(415, 'UNSUPPORTED_AUDIO', 'Format audio lagu ini tidak didukung.')
    }

    response.setHeader('Accept-Ranges', 'bytes')
    response.setHeader('Content-Type', contentType)

    const rangeHeader = request.headers.range
    if (!rangeHeader) {
      response.setHeader('Content-Length', fileStats.size)
      response.status(200)
      sendFileStream(filePath, response, next)
      return
    }

    const range = parseByteRange(rangeHeader, fileStats.size)
    if (!range) {
      response.setHeader('Content-Range', `bytes */${fileStats.size}`)
      response.status(416).json({
        error: {
          code: 'RANGE_NOT_SATISFIABLE',
          message: 'Rentang byte yang diminta tidak tersedia.',
        },
      })
      return
    }

    response.status(206)
    response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${fileStats.size}`)
    response.setHeader('Content-Length', range.end - range.start + 1)
    sendFileStream(filePath, response, next, range.start, range.end)
  })

  app.get('/api/tracks/:id/cover', async (request, response, next) => {
    const track = getTrack(options.database, parseTrackId(request.params.id))
    if (!track.cover_path) {
      throw new ApiError(404, 'COVER_NOT_FOUND', 'Sampul lagu tidak tersedia.')
    }

    const filePath = await resolveFileWithinDirectory(options.cacheDirectory, track.cover_path)
    const contentType = imageContentTypes[extname(filePath).toLowerCase()]
    if (!contentType) {
      throw new ApiError(404, 'COVER_NOT_FOUND', 'Sampul lagu tidak tersedia.')
    }
    response.setHeader('Content-Type', contentType)
    response.setHeader('X-Content-Type-Options', 'nosniff')
    sendFileStream(filePath, response, next)
  })

  app.use((_request, _response, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'))
  })

  const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error)
      return
    }

    if (error instanceof ApiError) {
      response.status(error.statusCode).json({
        error: { code: error.code, message: error.message },
      })
      return
    }

    const parserError = bodyParserError(error)
    if (parserError) {
      response.status(parserError.statusCode).json({
        error: { code: parserError.code, message: parserError.message },
      })
      return
    }

    console.error('API request failed:', error)
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server.' },
    })
  }
  app.use(errorHandler)

  return app
}
