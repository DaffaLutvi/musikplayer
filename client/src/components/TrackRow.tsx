import { useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import { formatDuration } from '../format'
import { useLibraryStore } from '../stores/libraryStore'
import { usePlayerStore } from '../stores/playerStore'
import type { Track } from '../types'
import { Icon } from './Icon'
import { TrackArtwork } from './TrackArtwork'
import { TrackLikeButton } from './TrackLikeButton'

interface TrackRowProps {
  track: Track
  index?: number
  style?: CSSProperties
  tabIndex?: number
  buttonRef?: (button: HTMLButtonElement | null) => void
  queueLoading?: boolean
  onPlay?: () => void
  onAddToQueue?: () => void
  onFocus?: () => void
  onCreatePlaylist?: () => void
  onRemoveFromPlaylist?: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
  canMoveUp?: boolean
  canMoveDown?: boolean
}

export function TrackRow({
  track,
  index,
  style,
  tabIndex = 0,
  buttonRef,
  queueLoading = false,
  onPlay,
  onAddToQueue,
  onFocus,
  onCreatePlaylist,
  onRemoveFromPlaylist,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
}: TrackRowProps) {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playlists = useLibraryStore((state) => state.playlists)
  const playlistsLoading = useLibraryStore((state) => state.playlistsLoading)
  const addTrackToPlaylist = useLibraryStore((state) => state.addTrackToPlaylist)
  const isCurrent = currentTrack?.id === track.id
  const [menuOpen, setMenuOpen] = useState(false)

  function handlePlayClick(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) onPlay?.()
  }

  function handlePlayPointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'touch') onPlay?.()
  }

  return (
    <div
      className={`track-row${isCurrent ? ' is-current' : ''}${menuOpen ? ' has-open-menu' : ''}`}
      style={style}
    >
      {index !== undefined && (
        <span className="track-number">{String(index + 1).padStart(2, '0')}</span>
      )}
      <button
        className="track-play-target"
        type="button"
        ref={buttonRef}
        tabIndex={tabIndex}
        aria-label={`${isCurrent && isPlaying ? 'Sedang diputar' : 'Putar'}: ${track.title}, ${track.artist}`}
        onClick={handlePlayClick}
        onDoubleClick={onPlay}
        onPointerUp={handlePlayPointerUp}
        onFocus={onFocus}
      >
        <span className="track-title-cell">
          <TrackArtwork trackId={track.id} coverUrl={track.cover_url} />
          <span className="track-copy">
            <span className="track-title">{track.title}</span>
            <span className="track-artist">{track.artist}</span>
          </span>
          {isCurrent && isPlaying && <span className="playing-label">Diputar</span>}
        </span>
      </button>
      <span className="track-album album-column">
        {track.album || 'Album tidak diketahui'}
      </span>
      <span className="track-duration duration-column">
        {formatDuration(track.duration)}
      </span>
      <TrackLikeButton track={track} />
      <details
        className="track-playlist-menu"
        onToggle={(event) => setMenuOpen(event.currentTarget.open)}
      >
        <summary
          aria-label={`Aksi untuk "${track.title}"`}
          title="Aksi lagu"
        >
          <Icon name="more" size={18} />
        </summary>
        <div className="track-playlist-menu-content">
          <span className="track-menu-heading">Tambah ke playlist</span>
          {playlistsLoading ? (
            <span className="track-menu-status" role="status">Memuat playlist...</span>
          ) : playlists.length === 0 ? (
            <span className="track-menu-status">Belum ada playlist.</span>
          ) : (
            playlists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                aria-label={`Tambah "${track.title}" ke playlist ${playlist.name}`}
                onClick={(event) => {
                  void addTrackToPlaylist(playlist.id, track)
                  event.currentTarget.closest('details')?.removeAttribute('open')
                }}
              >
                {playlist.name}
              </button>
            ))
          )}
          {onCreatePlaylist && (
            <button
              className="track-menu-create"
              type="button"
              onClick={(event) => {
                onCreatePlaylist()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}
            >
              Buat playlist baru
            </button>
          )}
          {onMoveUp && (
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={(event) => {
                onMoveUp()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}
            >
              <Icon name="up" size={16} />
              Pindahkan ke atas
            </button>
          )}
          {onMoveDown && (
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={(event) => {
                onMoveDown()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}
            >
              <Icon name="down" size={16} />
              Pindahkan ke bawah
            </button>
          )}
          {onRemoveFromPlaylist && (
            <button
              type="button"
              onClick={(event) => {
                onRemoveFromPlaylist()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}
            >
              <Icon name="remove" size={16} />
              Hapus dari playlist
            </button>
          )}
        </div>
      </details>
      {onAddToQueue && (
        <button
          className="icon-button queue-add-button"
          type="button"
          aria-label={`Tambahkan "${track.title}" ke antrean`}
          title={queueLoading ? 'Antrean sedang dimuat' : 'Tambahkan ke antrean'}
          disabled={queueLoading}
          onClick={onAddToQueue}
        >
          <Icon name="queueAdd" size={18} />
        </button>
      )}
    </div>
  )
}
