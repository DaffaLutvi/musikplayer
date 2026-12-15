import { useEffect, useState } from 'react'
import type { DragEvent } from 'react'
import { useLibraryStore } from '../stores/libraryStore'
import { usePlayerStore } from '../stores/playerStore'
import type { Playlist } from '../types'
import { Icon } from './Icon'
import { TrackResults } from './TrackResults'

interface PlaylistPageProps {
  playlistId: number
  onCreatePlaylist: () => void
  onEditPlaylist: (playlist: Playlist) => void
  onDeletePlaylist: (playlist: Playlist) => void
}

export function PlaylistPage({
  playlistId,
  onCreatePlaylist,
  onEditPlaylist,
  onDeletePlaylist,
}: PlaylistPageProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const playlist = useLibraryStore((state) =>
    state.playlists.find((item) => item.id === playlistId))
  const tracks = useLibraryStore((state) => state.playlistTracks[playlistId])
  const loadPlaylist = useLibraryStore((state) => state.loadPlaylist)
  const removeTrack = useLibraryStore((state) => state.removeTrackFromPlaylist)
  const reorderTracks = useLibraryStore((state) => state.reorderPlaylistTracks)
  const startFromContext = usePlayerStore((state) => state.startFromContext)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void loadPlaylist(playlistId, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return
        setError(requestError instanceof Error
          ? requestError.message
          : 'Playlist tidak dapat dimuat.')
        setLoading(false)
      })
    return () => controller.abort()
  }, [loadPlaylist, playlistId])

  const playlistTracks = tracks ?? []

  function playPlaylist() {
    const firstTrack = playlistTracks[0]
    if (!firstTrack || !playlist) return
    startFromContext(
      firstTrack,
      playlistTracks,
      { type: 'playlist', playlistId, name: playlist.name },
      false,
    )
  }

  function handleDrop(
    sourceTrackId: number,
    targetTrackId: number,
  ) {
    const reordered = [...playlistTracks]
    const sourceIndex = reordered.findIndex((track) => track.id === sourceTrackId)
    const targetIndex = reordered.findIndex((track) => track.id === targetTrackId)
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return
    const [source] = reordered.splice(sourceIndex, 1)
    if (!source) return
    const insertionIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex
    reordered.splice(insertionIndex, 0, source)
    void reorderTracks(playlistId, reordered.map((track) => track.id))
  }

  function moveTrack(trackId: number, direction: -1 | 1) {
    const currentIndex = playlistTracks.findIndex((track) => track.id === trackId)
    const targetIndex = currentIndex + direction
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= playlistTracks.length) return
    const reordered = [...playlistTracks]
    const [track] = reordered.splice(currentIndex, 1)
    if (!track) return
    reordered.splice(targetIndex, 0, track)
    void reorderTracks(playlistId, reordered.map((item) => item.id))
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
  }

  return (
    <section className="library-view" aria-labelledby="playlist-title">
      <header className="library-heading playlist-heading">
        <div>
          <p className="eyebrow">PLAYLIST</p>
          <h1 id="playlist-title">{playlist?.name ?? 'Playlist'}</h1>
          {playlist?.description && <p className="playlist-description">{playlist.description}</p>}
        </div>
        <div className="playlist-heading-actions">
          <button
            className="primary-button"
            type="button"
            disabled={!playlist || playlistTracks.length === 0 || loading}
            onClick={playPlaylist}
          >
            Putar
          </button>
          {playlist && (
            <details className="playlist-page-menu">
              <summary aria-label="Aksi playlist" title="Aksi playlist">
                <Icon name="more" size={18} />
              </summary>
              <div className="track-playlist-menu-content">
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open')
                    onEditPlaylist(playlist)
                  }}
                >
                  Ubah playlist
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open')
                    onDeletePlaylist(playlist)
                  }}
                >
                  Hapus playlist
                </button>
              </div>
            </details>
          )}
        </div>
      </header>

      {loading && playlistTracks.length === 0 && (
        <p className="collection-message" role="status" aria-live="polite">
          Memuat playlist...
        </p>
      )}
      {error && (
        <div className="collection-message" role="alert">
          <p>{error}</p>
          <a className="text-button" href="#playlists">Kembali ke playlist</a>
        </div>
      )}
      {!loading && !error && playlistTracks.length === 0 && (
        <div className="collection-message">
          <h2>Playlist ini belum berisi lagu</h2>
          <p>Gunakan menu aksi pada lagu untuk menambahkannya ke playlist ini.</p>
          <button className="text-button" type="button" onClick={onCreatePlaylist}>
            Buat playlist lain
          </button>
        </div>
      )}
      {playlistTracks.length > 0 && (
        <div
          className="playlist-track-results"
          onDragOver={handleDragOver}
        >
          <p className="playlist-reorder-hint">
            Seret lagu untuk mengubah urutan. Menu aksi menyediakan pilihan pemindahan dengan tombol.
          </p>
          <TrackResults
            tracks={playlistTracks}
            total={playlistTracks.length}
            onPlay={(track) => startFromContext(
              track,
              playlistTracks,
              { type: 'playlist', playlistId, name: playlist?.name ?? 'Playlist' },
              false,
            )}
            onCreatePlaylist={onCreatePlaylist}
            onRemoveFromPlaylist={(trackId) => {
              void removeTrack(playlistId, trackId)
            }}
            onReorder={handleDrop}
            onMoveTrack={moveTrack}
          />
        </div>
      )}
    </section>
  )
}
