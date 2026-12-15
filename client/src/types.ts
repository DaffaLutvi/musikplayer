export interface Track {
  id: number
  title: string
  artist: string
  album: string | null
  duration: number
  track_no: number | null
  year: number | null
  cover_url: string | null
  is_liked?: boolean
}

export interface TrackPage {
  tracks: Track[]
  total: number
  limit: number
  offset: number
}

export interface Playlist {
  id: number
  name: string
  description: string
  created_at: string
  updated_at: string
  track_count: number
}

export interface PlaylistDetail {
  playlist: Playlist
  tracks: Track[]
  total: number
}
