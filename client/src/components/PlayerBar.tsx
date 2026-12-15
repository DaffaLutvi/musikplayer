import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent as ReactMouseEvent } from 'react'
import { fetchTrack } from '../api'
import { formatDuration } from '../format'
import { useLibraryStore } from '../stores/libraryStore'
import { usePlayerStore } from '../stores/playerStore'
import type { RepeatMode } from '../stores/playerQueue'
import { Icon } from './Icon'
import { QueuePanel } from './QueuePanel'
import { TrackArtwork } from './TrackArtwork'
import { TrackLikeButton } from './TrackLikeButton'

export function PlayerBar() {
  const [expanded, setExpanded] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const toastMessage = usePlayerStore((state) => state.toastMessage)
  const dismissToast = usePlayerStore((state) => state.dismissToast)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (expanded && !dialog.open) dialog.showModal()
    else if (!expanded && dialog.open) dialog.close()
  }, [expanded])

  return (
    <>
      <footer className="player-dock" aria-label="Pemutar musik">
        <PlayerTrackInfo />
        <div className="dock-center">
          <PlaybackButtons />
          <Timeline idPrefix="dock" />
        </div>
        <div className="dock-volume">
          <QueueButton onClick={() => setQueueOpen(true)} />
          <VolumeControl idPrefix="dock" />
        </div>
        <div className="dock-compact-actions">
          <QueueButton onClick={() => setQueueOpen(true)} compact />
          <PlaybackButtons compact />
          <button
            className="icon-button expand-player-button"
            type="button"
            aria-label="Buka pemutar layar penuh"
            title="Buka pemutar layar penuh"
            disabled={!currentTrack}
            onClick={() => setExpanded(true)}
          >
            <Icon name="expand" />
          </button>
        </div>
        <div className="dock-mobile-timeline">
          <Timeline idPrefix="mobile-dock" />
        </div>
        {toastMessage && (
          <p className="player-toast" role="status" aria-live="polite">
            {toastMessage}
            <button
              className="toast-dismiss"
              type="button"
              aria-label="Tutup pemberitahuan"
              onClick={dismissToast}
            >
              <Icon name="close" size={16} />
            </button>
          </p>
        )}
      </footer>

      <dialog
        className="expanded-player"
        ref={dialogRef}
        aria-labelledby="expanded-player-title"
        onClose={() => setExpanded(false)}
        onClick={(event: ReactMouseEvent<HTMLDialogElement>) => {
          if (event.target === event.currentTarget) setExpanded(false)
        }}
        onCancel={(event) => {
          event.preventDefault()
          setExpanded(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            setExpanded(false)
          }
        }}
      >
        <div className="expanded-player-content">
          <header className="expanded-player-header">
            <p className="eyebrow">PEMUTAR MUSIK</p>
            <div className="expanded-header-actions">
              <QueueButton onClick={() => setQueueOpen(true)} />
              <button
                className="icon-button"
                type="button"
                aria-label="Tutup pemutar layar penuh"
                autoFocus
                onClick={() => setExpanded(false)}
              >
                <Icon name="close" />
              </button>
            </div>
          </header>
          <TrackArtwork
            trackId={currentTrack?.id ?? 0}
            coverUrl={currentTrack?.cover_url ?? null}
            size="large"
          />
          <div className="expanded-track-info">
            <p className="track-title" id="expanded-player-title">
              {currentTrack?.title ?? 'Belum ada lagu diputar'}
            </p>
            <p className="track-artist">{currentTrack?.artist ?? 'Pilih lagu untuk memulai.'}</p>
          </div>
          <PlaybackButtons />
          <Timeline idPrefix="expanded" />
          <VolumeControl idPrefix="expanded" />
        </div>
      </dialog>

      <QueuePanel open={queueOpen} onClose={() => setQueueOpen(false)} />
    </>
  )
}

function PlayerTrackInfo() {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const showToast = usePlayerStore((state) => state.showToast)
  const setLikedState = useLibraryStore((state) => state.setLikedState)

  useEffect(() => {
    if (!currentTrack || currentTrack.is_liked !== undefined) return
    const controller = new AbortController()
    void fetchTrack(currentTrack.id, controller.signal)
      .then((track) => {
        if (!controller.signal.aborted) {
          setLikedState(track.id, track.is_liked ?? false)
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          showToast(error instanceof Error
            ? `Status suka tidak dapat dimuat. ${error.message}`
            : 'Status suka tidak dapat dimuat.')
        }
      })
    return () => controller.abort()
  }, [currentTrack, setLikedState, showToast])

  return (
    <div className="player-track-info">
      <TrackArtwork
        trackId={currentTrack?.id ?? 0}
        coverUrl={currentTrack?.cover_url ?? null}
      />
      <div className="player-track-copy">
        <div className="player-track-title-line">
          <p className="track-title">
            {currentTrack?.title ?? 'Belum ada lagu diputar'}
          </p>
          {currentTrack && (
            <TrackLikeButton
              track={currentTrack}
              className="player-like-button"
            />
          )}
        </div>
        <p className="track-artist">
          {currentTrack?.artist ?? 'Pilih lagu untuk memulai.'}
        </p>
      </div>
    </div>
  )
}

function QueueButton({
  onClick,
  compact = false,
}: {
  onClick: () => void
  compact?: boolean
}) {
  return (
    <button
      className={`icon-button queue-open-button${compact ? ' compact-queue-button' : ''}`}
      type="button"
      aria-label="Buka antrean"
      title="Buka antrean"
      onClick={onClick}
    >
      <Icon name="queue" />
    </button>
  )
}

function PlaybackButtons({ compact = false }: { compact?: boolean }) {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const queue = usePlayerStore((state) => state.queue)
  const queueLoading = usePlayerStore((state) => state.queueLoading)
  const shuffle = usePlayerStore((state) => state.shuffle)
  const repeat = usePlayerStore((state) => state.repeat)
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle)
  const cycleRepeat = usePlayerStore((state) => state.cycleRepeat)
  const previousTrack = usePlayerStore((state) => state.previousTrack)
  const nextTrack = usePlayerStore((state) => state.nextTrack)
  const togglePlayback = usePlayerStore((state) => state.togglePlayback)
  const repeatLabel = getRepeatLabel(repeat)
  const hasQueue = queue.entries.length > 0

  return (
    <div className={`transport-controls${compact ? ' compact-controls' : ''}`}>
      {!compact && (
        <button
          className={`mode-button${shuffle ? ' is-active' : ''}`}
          type="button"
          aria-label={shuffle ? 'Matikan putar acak' : 'Aktifkan putar acak'}
          aria-pressed={shuffle}
          title={shuffle ? 'Putar acak aktif' : 'Putar acak'}
          disabled={queue.entries.length < 2 || queueLoading}
          onClick={toggleShuffle}
        >
          <Icon name="shuffle" size={18} />
        </button>
      )}
      {!compact && (
        <button
          className="transport-button"
          type="button"
          aria-label="Lagu sebelumnya"
          title="Lagu sebelumnya"
          disabled={!currentTrack || queueLoading}
          onClick={previousTrack}
        >
          <Icon name="previous" size={18} />
        </button>
      )}
      <button
        className="play-button"
        type="button"
        aria-label={isPlaying ? 'Jeda' : 'Putar'}
        title={isPlaying ? 'Jeda' : 'Putar'}
        disabled={!currentTrack && !hasQueue}
        onClick={() => void togglePlayback()}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} size={20} />
      </button>
      {!compact && (
        <button
          className="transport-button"
          type="button"
          aria-label="Lagu berikutnya"
          title="Lagu berikutnya"
          disabled={!hasQueue || queueLoading}
          onClick={() => nextTrack()}
        >
          <Icon name="next" size={18} />
        </button>
      )}
      {!compact && (
        <button
          className={`mode-button${repeat !== 'off' ? ' is-active' : ''}`}
          type="button"
          aria-label={`Mode ulangi: ${repeatLabel}. Ubah mode.`}
          aria-pressed={repeat !== 'off'}
          title={`Mode ulangi: ${repeatLabel}`}
          disabled={!hasQueue || queueLoading}
          onClick={cycleRepeat}
        >
          <Icon name={repeat === 'one' ? 'repeatOne' : 'repeat'} size={18} />
        </button>
      )}
    </div>
  )
}

function getRepeatLabel(repeat: RepeatMode): string {
  if (repeat === 'all') return 'ulangi semua'
  if (repeat === 'one') return 'ulangi satu'
  return 'nonaktif'
}

function Timeline({ idPrefix }: { idPrefix: string }) {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const position = usePlayerStore((state) => state.position)
  const duration = usePlayerStore((state) => state.duration)
  const seek = usePlayerStore((state) => state.seek)
  const inputId = `${idPrefix}-position`
  const max = Math.max(duration, 1)

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    seek(Number(event.currentTarget.value))
  }

  return (
    <div className="timeline">
      <label
        className={`timeline-label${!currentTrack || duration <= 0 ? ' is-disabled' : ''}`}
        htmlFor={inputId}
      >
        Posisi lagu
      </label>
      <span className="timeline-time">{formatDuration(position)}</span>
      <input
        id={inputId}
        className="range-input seek-input"
        type="range"
        min="0"
        max={max}
        step="0.1"
        value={Math.min(position, max)}
        aria-valuetext={`${formatDuration(position)} dari ${formatDuration(duration)}`}
        disabled={!currentTrack || duration <= 0}
        onChange={handleChange}
      />
      <span className="timeline-time">{formatDuration(duration)}</span>
    </div>
  )
}

function VolumeControl({ idPrefix }: { idPrefix: string }) {
  const volume = usePlayerStore((state) => state.volume)
  const setVolume = usePlayerStore((state) => state.setVolume)
  const toggleMute = usePlayerStore((state) => state.toggleMute)
  const inputId = `${idPrefix}-volume`
  const muted = volume === 0

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setVolume(Number(event.currentTarget.value))
  }

  return (
    <div className="volume-control">
      <button
        className="icon-button mute-button"
        type="button"
        aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
        aria-pressed={muted}
        title={muted ? 'Aktifkan suara' : 'Bisukan suara'}
        onClick={toggleMute}
      >
        <Icon name={muted ? 'mute' : 'volume'} size={18} />
      </button>
      <label htmlFor={inputId}>Volume</label>
      <input
        id={inputId}
        className="range-input volume-input"
        type="range"
        min="0"
        max="1"
        step="0.01"
        value={volume}
        onChange={handleChange}
      />
    </div>
  )
}
