import { createHash } from 'node:crypto'
import { readdir, realpath, rm, stat, writeFile, mkdir } from 'node:fs/promises'
import { basename, extname, join, relative, resolve, sep, isAbsolute } from 'node:path'
import Database from 'better-sqlite3'
import { parseFile, selectCover } from 'music-metadata'
import type { TrackRow } from '../database.js'

const audioExtensions = new Set(['.mp3', '.flac', '.m4a', '.mp4', '.ogg', '.oga', '.wav'])
const coverExtensions: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

export interface ScanResult {
  added: number
  updated: number
  removed: number
}

interface TrackTags {
  title?: string
  artist?: string
  album?: string
  track?: { no?: number | null }
  year?: number
}

interface TrackMetadata {
  title: string
  artist: string
  album: string | null
  duration: number
  trackNo: number | null
  year: number | null
}

export class ScanInProgressError extends Error {
  constructor() {
    super('Pemindaian pustaka sedang berlangsung.')
    this.name = 'ScanInProgressError'
  }
}

export function normalizeTrackMetadata(
  filePath: string,
  tags: TrackTags,
  duration: number | undefined,
): TrackMetadata {
  const title = tags.title?.trim()
  const artist = tags.artist?.trim()
  const album = tags.album?.trim()
  const trackNo = tags.track?.no

  return {
    title: title || basename(filePath, extname(filePath)),
    artist: artist || 'Unknown Artist',
    album: album || null,
    duration: duration !== undefined && Number.isFinite(duration) && duration >= 0 ? duration : 0,
    trackNo: trackNo !== undefined && trackNo !== null && Number.isInteger(trackNo) ? trackNo : null,
    year: tags.year !== undefined && Number.isInteger(tags.year) ? tags.year : null,
  }
}

function isWithinDirectory(directory: string, target: string): boolean {
  const relativePath = relative(directory, target)
  return relativePath !== '' &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
}

async function collectAudioFiles(root: string): Promise<string[]> {
  const files: string[] = []
  const directories = [root]

  while (directories.length > 0) {
    const directory = directories.pop()
    if (!directory) continue

    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        directories.push(path)
      } else if (entry.isFile() && audioExtensions.has(extname(entry.name).toLowerCase())) {
        files.push(path)
      }
    }
  }

  return files
}

function isErrnoError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

function removeCachedFile(cacheDirectory: string, coverPath: string): Promise<void> {
  const resolvedCache = resolve(cacheDirectory)
  const resolvedCover = resolve(coverPath)
  if (!isWithinDirectory(resolvedCache, resolvedCover)) {
    console.warn(`Cached cover is outside CACHE_DIR and was not removed: ${coverPath}`)
    return Promise.resolve()
  }

  return rm(resolvedCover, { force: true }).catch((error: unknown) => {
    console.warn(`Could not remove cached cover ${resolvedCover}:`, error)
  })
}

export async function scanLibrary(
  database: Database.Database,
  musicDirectory: string,
  cacheDirectory: string,
): Promise<ScanResult> {
  const root = await realpath(resolve(musicDirectory))
  const rootStats = await stat(root)
  if (!rootStats.isDirectory()) {
    throw new Error('MUSIC_DIR harus menunjuk ke sebuah folder.')
  }

  const files = await collectAudioFiles(root)
  const existingTracks = database.prepare('SELECT * FROM tracks').all() as TrackRow[]
  const existingByPath = new Map(existingTracks.map((track) => [track.file_path, track]))
  const seenPaths = new Set<string>()
  const result: ScanResult = { added: 0, updated: 0, removed: 0 }

  await mkdir(cacheDirectory, { recursive: true })

  const upsertTrack = database.prepare(`
    INSERT INTO tracks (
      file_path, title, artist, album, duration, track_no, year, cover_path, file_mtime, created_at
    ) VALUES (
      @filePath, @title, @artist, @album, @duration, @trackNo, @year, @coverPath, @fileMtime, @createdAt
    )
    ON CONFLICT(file_path) DO UPDATE SET
      title = excluded.title,
      artist = excluded.artist,
      album = excluded.album,
      duration = excluded.duration,
      track_no = excluded.track_no,
      year = excluded.year,
      cover_path = excluded.cover_path,
      file_mtime = excluded.file_mtime
  `)

  for (const candidatePath of files) {
    let filePath: string
    let fileStats: Awaited<ReturnType<typeof stat>>

    try {
      filePath = await realpath(candidatePath)
      if (!isWithinDirectory(root, filePath)) continue
      fileStats = await stat(filePath)
    } catch (error) {
      if (isErrnoError(error) && error.code === 'ENOENT') continue
      throw error
    }

    if (!fileStats.isFile()) continue

    const fileMtime = fileStats.mtimeMs
    seenPaths.add(filePath)
    const previous = existingByPath.get(filePath)
    if (previous?.file_mtime === fileMtime) continue

    let metadata
    try {
      metadata = await parseFile(filePath, { duration: true })
    } catch (error) {
      console.warn(`Could not read audio metadata from ${filePath}; keeping it out of the index:`, error)
      continue
    }

    const currentStats = await stat(filePath)
    if (currentStats.mtimeMs !== fileMtime) {
      console.warn(`File changed during scan and will be checked again later: ${filePath}`)
      continue
    }

    const tags = normalizeTrackMetadata(filePath, metadata.common, metadata.format.duration)
    const picture = selectCover(metadata.common.picture)
    const extension = picture ? coverExtensions[picture.format.toLowerCase()] : undefined
    let coverPath: string | null = null

    if (picture && extension) {
      const coverName = createHash('sha256')
        .update(filePath)
        .update(String(fileMtime))
        .digest('hex')
      coverPath = join(cacheDirectory, `${coverName}${extension}`)
      await writeFile(coverPath, picture.data)
    }

    try {
      upsertTrack.run({
        filePath,
        ...tags,
        coverPath,
        fileMtime,
        createdAt: new Date().toISOString(),
      })
    } catch (error) {
      if (coverPath) await removeCachedFile(cacheDirectory, coverPath)
      throw error
    }

    if (previous) {
      result.updated += 1
      if (previous.cover_path && previous.cover_path !== coverPath) {
        await removeCachedFile(cacheDirectory, previous.cover_path)
      }
    } else {
      result.added += 1
    }
  }

  const missingTracks = existingTracks.filter((track) => !seenPaths.has(track.file_path))
  const deleteTrack = database.prepare('DELETE FROM tracks WHERE id = ?')
  const deleteMissing = database.transaction(() => {
    for (const track of missingTracks) deleteTrack.run(track.id)
  })
  deleteMissing()
  result.removed = missingTracks.length

  for (const track of missingTracks) {
    if (track.cover_path) await removeCachedFile(cacheDirectory, track.cover_path)
  }

  return result
}

export function createLibraryScanner(
  database: Database.Database,
  musicDirectory: string | undefined,
  cacheDirectory: string,
): () => Promise<ScanResult> {
  let scanInProgress = false

  return async () => {
    if (!musicDirectory) {
      throw new Error('MUSIC_DIR belum dikonfigurasi. Isi server/.env sebelum memindai pustaka.')
    }
    if (scanInProgress) throw new ScanInProgressError()

    scanInProgress = true
    try {
      return await scanLibrary(database, musicDirectory, cacheDirectory)
    } finally {
      scanInProgress = false
    }
  }
}
