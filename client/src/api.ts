import type { Track, TrackPage } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTrack(value: unknown): value is Track {
  return isRecord(value) &&
    typeof value.id === 'number' &&
    Number.isSafeInteger(value.id) &&
    typeof value.title === 'string' &&
    typeof value.artist === 'string' &&
    (typeof value.album === 'string' || value.album === null) &&
    typeof value.duration === 'number' &&
    Number.isFinite(value.duration) &&
    (typeof value.track_no === 'number' || value.track_no === null) &&
    (typeof value.year === 'number' || value.year === null) &&
    (typeof value.cover_url === 'string' || value.cover_url === null)
}

function isTrackPage(value: unknown): value is TrackPage {
  return isRecord(value) &&
    Array.isArray(value.tracks) &&
    value.tracks.every(isTrack) &&
    typeof value.total === 'number' &&
    Number.isSafeInteger(value.total) &&
    typeof value.limit === 'number' &&
    Number.isSafeInteger(value.limit) &&
    typeof value.offset === 'number' &&
    Number.isSafeInteger(value.offset)
}

export async function fetchTrackPage(
  limit: number,
  offset: number,
  signal: AbortSignal,
): Promise<TrackPage> {
  let response: Response
  try {
    response = await fetch(`/api/tracks?query=&limit=${limit}&offset=${offset}&sort=title`, {
      signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new Error('Tidak dapat terhubung ke server musik.')
  }

  if (!response.ok) {
    throw new Error(`Daftar lagu gagal dimuat (HTTP ${response.status}).`)
  }

  const body: unknown = await response.json().catch(() => undefined)
  if (!isTrackPage(body)) {
    throw new Error('Data daftar lagu dari server tidak sesuai format.')
  }
  return body
}

export async function fetchAllTracks(signal: AbortSignal): Promise<Track[]> {
  const tracks: Track[] = []
  let total = 0

  do {
    const page = await fetchTrackPage(100, tracks.length, signal)
    total = page.total
    if (page.tracks.length === 0 && tracks.length < total) {
      throw new Error('Daftar lagu tidak lengkap dari server.')
    }
    tracks.push(...page.tracks)
  } while (tracks.length < total)

  if (tracks.length !== total) {
    throw new Error('Daftar lagu berubah saat antrean sedang dimuat.')
  }
  return tracks
}
