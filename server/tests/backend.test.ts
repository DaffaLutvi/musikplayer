import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { openDatabase, type TrackRow } from '../src/database.js'
import { createLibraryScanner, scanLibrary } from '../src/library/scanner.js'

describe('backend library', () => {
  let database: Database.Database
  let temporaryDirectory: string
  let musicDirectory: string
  let cacheDirectory: string
  let server: Server | undefined

  beforeEach(async () => {
    database = openDatabase(':memory:')
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'musik-player-test-'))
    musicDirectory = join(temporaryDirectory, 'music')
    cacheDirectory = join(temporaryDirectory, 'cache')
    await mkdir(musicDirectory)
  })

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => (error ? reject(error) : resolve()))
      })
      server = undefined
    }
    database.close()
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  it('uses the filename and unknown artist when audio tags are missing', async () => {
    const nestedDirectory = join(musicDirectory, 'collection', 'disc-one')
    await mkdir(nestedDirectory, { recursive: true })
    const filePath = join(nestedDirectory, 'untagged-song.wav')
    await writeFile(filePath, createSilentWave())

    await expect(scanLibrary(database, musicDirectory, cacheDirectory)).resolves.toEqual({
      added: 1,
      updated: 0,
      removed: 0,
    })

    const track = database
      .prepare('SELECT * FROM tracks WHERE file_path = ?')
      .get(filePath) as TrackRow | undefined
    expect(track).toMatchObject({
      title: 'untagged-song',
      artist: 'Unknown Artist',
      album: null,
    })
    await expect(scanLibrary(database, musicDirectory, cacheDirectory)).resolves.toEqual({
      added: 0,
      updated: 0,
      removed: 0,
    })

    await rm(filePath)
    await expect(scanLibrary(database, musicDirectory, cacheDirectory)).resolves.toEqual({
      added: 0,
      updated: 0,
      removed: 1,
    })
  })

  it('searches title, artist, and album and returns the total', async () => {
    const firstTrackId = insertTrack(
      database,
      join(musicDirectory, 'one.mp3'),
      'Blue Hour',
      'Karsa',
      'Night Notes',
    )
    insertTrack(database, join(musicDirectory, 'two.mp3'), 'Morning', 'Ambient Karsa', 'Light')
    insertTrack(database, join(musicDirectory, 'three.mp3'), 'Noon', 'Nara', 'Night Notes')
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))

    const response = await fetch(`${serverUrl(server)}/api/tracks?query=karsa&limit=1&offset=0`)
    const body = await response.json() as {
      tracks: Array<{ title: string; artist: string }>
      total: number
      limit: number
      offset: number
    }

    expect(response.status).toBe(200)
    expect(body.total).toBe(2)
    expect(body.tracks).toHaveLength(1)
    expect(body.limit).toBe(1)
    expect(body.offset).toBe(0)

    const albumSearch = await fetch(`${serverUrl(server)}/api/tracks?query=night%20notes`)
    const albumBody = await albumSearch.json() as { total: number }
    expect(albumBody.total).toBe(2)

    const trackResponse = await fetch(`${serverUrl(server)}/api/tracks/${firstTrackId}`)
    const trackBody = await trackResponse.json() as { id: number; title: string; file_path?: string }
    expect(trackResponse.status).toBe(200)
    expect(trackBody).toMatchObject({ id: firstTrackId, title: 'Blue Hour' })
    expect(trackBody.file_path).toBeUndefined()
  })

  it('scans on demand and returns the scan counts', async () => {
    await writeFile(join(musicDirectory, 'new-song.wav'), createSilentWave())
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: createLibraryScanner(database, musicDirectory, cacheDirectory),
    }))

    const response = await fetch(`${serverUrl(server)}/api/library/scan`, { method: 'POST' })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ added: 1, updated: 0, removed: 0 })
  })

  it('reorders playlist tracks and writes contiguous positions', async () => {
    const trackIds = [
      insertTrack(database, join(musicDirectory, 'one.mp3'), 'One', 'Artist', null),
      insertTrack(database, join(musicDirectory, 'two.mp3'), 'Two', 'Artist', null),
      insertTrack(database, join(musicDirectory, 'three.mp3'), 'Three', 'Artist', null),
    ]
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))

    const created = await postJson(`${serverUrl(server)}/api/playlists`, { name: 'Pilihan' })
    const { playlist } = await created.json() as { playlist: { id: number } }
    for (const trackId of trackIds) {
      await postJson(`${serverUrl(server)}/api/playlists/${playlist.id}/tracks`, {
        track_id: trackId,
      })
    }

    const reorderedIds = [trackIds[2], trackIds[0], trackIds[1]]
    const reorderResponse = await fetch(
      `${serverUrl(server)}/api/playlists/${playlist.id}/tracks/order`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ track_ids: reorderedIds }),
      },
    )
    expect(reorderResponse.status).toBe(200)
    await expect(reorderResponse.json()).resolves.toEqual({ track_ids: reorderedIds })

    const positions = database.prepare(`
      SELECT track_id, position FROM playlist_tracks
      WHERE playlist_id = ? ORDER BY position ASC
    `).all(playlist.id) as Array<{ track_id: number; position: number }>
    expect(positions).toEqual(reorderedIds.map((trackId, position) => ({ track_id: trackId, position })))
  })

  it('does not duplicate a playlist track when it is added twice', async () => {
    const trackId = insertTrack(database, join(musicDirectory, 'one.mp3'), 'One', 'Artist', null)
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))
    const created = await postJson(`${serverUrl(server)}/api/playlists`, { name: 'Pilihan' })
    const { playlist } = await created.json() as { playlist: { id: number } }
    const url = `${serverUrl(server)}/api/playlists/${playlist.id}/tracks`

    const first = await postJson(url, { track_id: trackId })
    const duplicate = await postJson(url, { track_id: trackId })
    expect(first.status).toBe(201)
    await expect(first.json()).resolves.toEqual({ added: true })
    expect(duplicate.status).toBe(200)
    await expect(duplicate.json()).resolves.toEqual({ added: false })
    expect(database.prepare(
      'SELECT COUNT(*) AS total FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
    ).get(playlist.id, trackId)).toMatchObject({ total: 1 })
  })

  it('keeps playlist positions contiguous after removing a track', async () => {
    const trackIds = ['one', 'two', 'three', 'four'].map((name) =>
      insertTrack(database, join(musicDirectory, `${name}.mp3`), name, 'Artist', null),
    )
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))
    const created = await postJson(`${serverUrl(server)}/api/playlists`, { name: 'Pilihan' })
    const { playlist } = await created.json() as { playlist: { id: number } }
    for (const trackId of trackIds) {
      await postJson(`${serverUrl(server)}/api/playlists/${playlist.id}/tracks`, {
        track_id: trackId,
      })
    }

    const removed = await fetch(
      `${serverUrl(server)}/api/playlists/${playlist.id}/tracks/${trackIds[1]}`,
      { method: 'DELETE' },
    )
    expect(removed.status).toBe(200)
    const positions = database.prepare(`
      SELECT track_id, position FROM playlist_tracks
      WHERE playlist_id = ? ORDER BY position ASC
    `).all(playlist.id) as Array<{ track_id: number; position: number }>
    expect(positions).toEqual([
      { track_id: trackIds[0], position: 0 },
      { track_id: trackIds[2], position: 1 },
      { track_id: trackIds[3], position: 2 },
    ])
  })

  it('cascades playlist and track deletes and keeps like state in track responses', async () => {
    const trackId = insertTrack(database, join(musicDirectory, 'one.mp3'), 'One', 'Artist', null)
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))
    const created = await postJson(`${serverUrl(server)}/api/playlists`, { name: 'Pilihan' })
    const { playlist } = await created.json() as { playlist: { id: number } }
    await postJson(`${serverUrl(server)}/api/playlists/${playlist.id}/tracks`, {
      track_id: trackId,
    })
    const liked = await fetch(`${serverUrl(server)}/api/tracks/${trackId}/like`, {
      method: 'PUT',
    })
    expect(liked.status).toBe(200)

    const trackResponse = await fetch(`${serverUrl(server)}/api/tracks/${trackId}`)
    await expect(trackResponse.json()).resolves.toMatchObject({ id: trackId, is_liked: true })
    const likedPage = await fetch(`${serverUrl(server)}/api/tracks/liked?limit=1&offset=0`)
    await expect(likedPage.json()).resolves.toMatchObject({
      total: 1,
      tracks: [{ id: trackId, is_liked: true }],
    })

    const deletedPlaylist = await fetch(`${serverUrl(server)}/api/playlists/${playlist.id}`, {
      method: 'DELETE',
    })
    expect(deletedPlaylist.status).toBe(200)
    expect(database.prepare('SELECT COUNT(*) AS total FROM playlist_tracks').get())
      .toMatchObject({ total: 0 })

    database.prepare('DELETE FROM tracks WHERE id = ?').run(trackId)
    expect(database.prepare('SELECT COUNT(*) AS total FROM liked_tracks').get())
      .toMatchObject({ total: 0 })

    const unliked = await fetch(`${serverUrl(server)}/api/tracks/${trackId}/like`, {
      method: 'DELETE',
    })
    expect(unliked.status).toBe(404)
  })

  it('serves byte ranges and rejects unsatisfiable ranges', async () => {
    const filePath = join(musicDirectory, 'range-test.mp3')
    await writeFile(filePath, '0123456789')
    const trackId = insertTrack(database, filePath, 'Range Test', 'Unknown Artist', null)
    server = await startServer(createApp({
      database,
      musicDirectory,
      cacheDirectory,
      scanLibrary: async () => ({ added: 0, updated: 0, removed: 0 }),
    }))

    const response = await fetch(`${serverUrl(server)}/api/tracks/${trackId}/stream`, {
      headers: { Range: 'bytes=2-5' },
    })
    expect(response.status).toBe(206)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(await response.text()).toBe('2345')

    const suffixRange = await fetch(`${serverUrl(server)}/api/tracks/${trackId}/stream`, {
      headers: { Range: 'bytes=-3' },
    })
    expect(suffixRange.status).toBe(206)
    expect(suffixRange.headers.get('content-range')).toBe('bytes 7-9/10')
    expect(await suffixRange.text()).toBe('789')

    const invalidRange = await fetch(`${serverUrl(server)}/api/tracks/${trackId}/stream`, {
      headers: { Range: 'bytes=10-' },
    })
    expect(invalidRange.status).toBe(416)
    expect(invalidRange.headers.get('content-range')).toBe('bytes */10')

    const outsidePath = join(temporaryDirectory, 'outside.mp3')
    await writeFile(outsidePath, 'not inside the music folder')
    const outsideTrackId = insertTrack(database, outsidePath, 'Outside', 'Unknown Artist', null)
    const outsideResponse = await fetch(
      `${serverUrl(server)}/api/tracks/${outsideTrackId}/stream`,
    )
    expect(outsideResponse.status).toBe(404)
  })
})

function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function createSilentWave(): Buffer {
  const wave = Buffer.alloc(46)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(38, 4)
  wave.write('WAVE', 8)
  wave.write('fmt ', 12)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(8000, 24)
  wave.writeUInt32LE(16000, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(2, 40)
  return wave
}

function insertTrack(
  database: Database.Database,
  filePath: string,
  title: string,
  artist: string,
  album: string | null,
): number {
  const result = database.prepare(`
    INSERT INTO tracks (
      file_path, title, artist, album, duration, track_no, year, cover_path, file_mtime, created_at
    ) VALUES (?, ?, ?, ?, 1, NULL, NULL, NULL, 0, ?)
  `).run(filePath, title, artist, album, new Date().toISOString())
  return Number(result.lastInsertRowid)
}

async function startServer(app: ReturnType<typeof createApp>): Promise<Server> {
  const testServer = createServer(app)
  await new Promise<void>((resolve, reject) => {
    testServer.once('error', reject)
    testServer.listen(0, '127.0.0.1', resolve)
  })
  return testServer
}

function serverUrl(server: Server): string {
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Test server did not bind to a TCP port.')
  }
  return `http://127.0.0.1:${address.port}`
}
