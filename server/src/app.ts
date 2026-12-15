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

function getTrack(database: Database.Database, id: number): TrackRow {
  const track = database.prepare('SELECT * FROM tracks WHERE id = ?').get(id) as TrackRow | undefined
  if (!track) throw new ApiError(404, 'TRACK_NOT_FOUND', 'Lagu tidak ditemukan.')
  return track
}

function toTrackResponse(track: TrackRow): TrackResponse {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    track_no: track.track_no,
    year: track.year,
    cover_url: track.cover_path ? `/api/tracks/${track.id}/cover` : null,
  }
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
      ? "WHERE title LIKE ? ESCAPE '!' OR artist LIKE ? ESCAPE '!' OR album LIKE ? ESCAPE '!'"
      : ''
    const orderBy = sort.text
      ? `${sort.column} COLLATE NOCASE ASC, id ASC`
      : `${sort.column} ASC, id ASC`
    const pattern = `%${query.replace(/[!%_]/g, '!$&')}%`
    const tracks = query
      ? options.database
        .prepare(`SELECT * FROM tracks ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .all(pattern, pattern, pattern, limit, offset) as TrackRow[]
      : options.database
        .prepare(`SELECT * FROM tracks ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .all(limit, offset) as TrackRow[]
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

  app.get('/api/tracks/:id', (request, response) => {
    const track = getTrack(options.database, parseTrackId(request.params.id))
    response.json(toTrackResponse(track))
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

    console.error('API request failed:', error)
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server.' },
    })
  }
  app.use(errorHandler)

  return app
}
