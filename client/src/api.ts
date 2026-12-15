import type { Playlist, PlaylistDetail, Track, TrackPage } from './types'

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
    (typeof value.cover_url === 'string' || value.cover_url === null) &&
    (value.is_liked === undefined || typeof value.is_liked === 'boolean')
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
  query = '',
): Promise<TrackPage> {
  const search = new URLSearchParams({
    query,
    limit: String(limit),
    offset: String(offset),
    sort: 'title',
  })
  let response: Response
  try {
    response = await fetch(`/api/tracks?${search}`, { signal })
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

export async function fetchLikedTrackPage(
  limit: number,
  offset: number,
  signal: AbortSignal,
): Promise<TrackPage> {
  const search = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  const body = await requestJson(`/api/tracks/liked?${search}`, { signal })
  if (!isTrackPage(body)) {
    throw new Error('Data lagu yang disukai dari server tidak sesuai format.')
  }
  return body
}

export async function fetchPlaylists(signal?: AbortSignal): Promise<Playlist[]> {
  const body = await requestJson('/api/playlists', { signal })
  if (!isRecord(body) || !Array.isArray(body.playlists) || !body.playlists.every(isPlaylist)) {
    throw new Error('Data playlist dari server tidak sesuai format.')
  }
  return body.playlists
}

export async function fetchPlaylist(
  playlistId: number,
  signal?: AbortSignal,
): Promise<PlaylistDetail> {
  const body = await requestJson(`/api/playlists/${playlistId}`, { signal })
  if (
    !isRecord(body) ||
    !isPlaylist(body.playlist) ||
    !Array.isArray(body.tracks) ||
    !body.tracks.every(isTrack) ||
    body.total !== body.tracks.length
  ) {
    throw new Error('Data playlist dari server tidak sesuai format.')
  }
  return {
    playlist: body.playlist,
    tracks: body.tracks,
    total: body.total,
  }
}

export async function fetchTrack(trackId: number, signal?: AbortSignal): Promise<Track> {
  const body = await requestJson(`/api/tracks/${trackId}`, { signal })
  if (!isTrack(body)) {
    throw new Error('Data lagu dari server tidak sesuai format.')
  }
  return body
}

export async function createPlaylist(input: {
  name: string
  description: string
}): Promise<Playlist> {
  const body = await requestJson('/api/playlists', jsonRequest('POST', input))
  if (!isRecord(body) || !isPlaylist(body.playlist)) {
    throw new Error('Data playlist dari server tidak sesuai format.')
  }
  return body.playlist
}

export async function updatePlaylist(
  playlistId: number,
  input: { name: string; description: string },
): Promise<Playlist> {
  const body = await requestJson(`/api/playlists/${playlistId}`, jsonRequest('PATCH', input))
  if (!isRecord(body) || !isPlaylist(body.playlist)) {
    throw new Error('Data playlist dari server tidak sesuai format.')
  }
  return body.playlist
}

export async function deletePlaylist(playlistId: number): Promise<void> {
  await requestJson(`/api/playlists/${playlistId}`, { method: 'DELETE' })
}

export async function addTrackToPlaylist(
  playlistId: number,
  trackId: number,
): Promise<boolean> {
  const body = await requestJson(
    `/api/playlists/${playlistId}/tracks`,
    jsonRequest('POST', { track_id: trackId }),
  )
  if (!isRecord(body) || typeof body.added !== 'boolean') {
    throw new Error('Respons penambahan lagu tidak sesuai format.')
  }
  return body.added
}

export async function removeTrackFromPlaylist(
  playlistId: number,
  trackId: number,
): Promise<void> {
  await requestJson(`/api/playlists/${playlistId}/tracks/${trackId}`, {
    method: 'DELETE',
  })
}

export async function reorderPlaylistTracks(
  playlistId: number,
  trackIds: number[],
): Promise<void> {
  await requestJson(
    `/api/playlists/${playlistId}/tracks/order`,
    jsonRequest('PUT', { track_ids: trackIds }),
  )
}

export async function setTrackLiked(trackId: number, liked: boolean): Promise<void> {
  await requestJson(`/api/tracks/${trackId}/like`, {
    method: liked ? 'PUT' : 'DELETE',
  })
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

function isPlaylist(value: unknown): value is Playlist {
  return isRecord(value) &&
    typeof value.id === 'number' &&
    Number.isSafeInteger(value.id) &&
    typeof value.name === 'string' &&
    typeof value.description === 'string' &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    typeof value.track_count === 'number' &&
    Number.isSafeInteger(value.track_count)
}

function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }
}

async function requestJson(path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new Error('Tidak dapat terhubung ke server musik.')
  }

  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const message = isRecord(body) &&
      isRecord(body.error) &&
      typeof body.error.message === 'string'
      ? body.error.message
      : `Permintaan gagal (HTTP ${response.status}).`
    throw new Error(message)
  }
  return body
}
