export interface Track {
  id: number
  title: string
  artist: string
  album: string | null
  duration: number
  track_no: number | null
  year: number | null
  cover_url: string | null
}

export interface TrackPage {
  tracks: Track[]
  total: number
  limit: number
  offset: number
}
