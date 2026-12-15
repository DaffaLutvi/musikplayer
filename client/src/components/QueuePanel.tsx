import { useEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  MouseEvent,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { usePlayerStore } from '../stores/playerStore'
import { currentQueueIndex } from '../stores/playerQueue'
import { formatDuration } from '../format'
import { Icon } from './Icon'
import { TrackArtwork } from './TrackArtwork'

interface QueuePanelProps {
  open: boolean
  onClose: () => void
}

const QUEUE_ROW_HEIGHT = 76

export function QueuePanel({ open, onClose }: QueuePanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [draggedEntryId, setDraggedEntryId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const queue = usePlayerStore((state) => state.queue)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queueLoading = usePlayerStore((state) => state.queueLoading)
  const playQueueEntry = usePlayerStore((state) => state.playQueueEntry)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeQueuedEntry = usePlayerStore((state) => state.removeQueuedEntry)
  const moveQueuedEntry = usePlayerStore((state) => state.moveQueuedEntry)
  const moveQueuedEntryBy = usePlayerStore((state) => state.moveQueuedEntryBy)
  const clearQueue = usePlayerStore((state) => state.clearQueue)
  const currentIndex = currentQueueIndex(queue)
  const upcoming = queue.entries.slice(currentIndex + 1)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  const virtualizer = useVirtualizer({
    count: upcoming.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => QUEUE_ROW_HEIGHT,
    overscan: 6,
    getItemKey: (index) => upcoming[index]?.id ?? index,
  })

  function handleDragStart(event: DragEvent<HTMLDivElement>, entryId: string) {
    setDraggedEntryId(entryId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', entryId)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetEntryId: string) {
    event.preventDefault()
    const sourceEntryId = draggedEntryId ?? event.dataTransfer.getData('text/plain')
    if (sourceEntryId && sourceEntryId !== targetEntryId) {
      moveQueuedEntry(sourceEntryId, targetEntryId)
    }
    setDraggedEntryId(null)
    setDropTargetId(null)
  }

  function handleQueueKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  return (
    <dialog
      className="queue-drawer"
      ref={dialogRef}
      aria-labelledby="queue-title"
      onClose={onClose}
      onClick={(event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={handleQueueKeyDown}
    >
      <header className="queue-header">
        <div>
          <p className="eyebrow">PEMUTAR MUSIK</p>
          <h2 id="queue-title">Antrean</h2>
          <p className="queue-hint">Seret lagu untuk mengubah urutan.</p>
        </div>
        <div className="queue-header-actions">
          <button
            className="text-button queue-clear-button"
            type="button"
            disabled={queueLoading || upcoming.length === 0}
            onClick={clearQueue}
          >
            Kosongkan antrean
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="Tutup antrean"
            title="Tutup antrean"
            autoFocus
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
      </header>

      {queueLoading && (
        <p className="queue-loading" role="status" aria-live="polite">
          Memuat antrean pustaka...
        </p>
      )}

      {currentTrack && (
        <section className="queue-current" aria-label="Lagu yang sedang diputar">
          <p className="queue-section-label">Sedang diputar</p>
          <div className="queue-current-track">
            <TrackArtwork trackId={currentTrack.id} coverUrl={currentTrack.cover_url} />
            <div className="queue-track-copy">
              <p className="track-title">{currentTrack.title}</p>
              <p className="track-artist">{currentTrack.artist}</p>
            </div>
          </div>
        </section>
      )}

      <section className="queue-upcoming-section" aria-label="Lagu berikutnya">
        <div className="queue-upcoming-heading">
          <div>
            <p className="queue-section-label">Berikutnya</p>
            {queue.context && (
              <p className="queue-context-label">
                {queue.context.type === 'library' ? 'Dari pustaka' : queue.context.name}
              </p>
            )}
          </div>
          <span className="queue-count">{upcoming.length} lagu</span>
        </div>

        {upcoming.length === 0 ? (
          <div className="queue-empty-state">
            <Icon name="queue" size={26} />
            <p>{currentTrack ? 'Tidak ada lagu berikutnya.' : 'Belum ada lagu di antrean.'}</p>
            <span>Tambahkan lagu dari pustaka untuk mengisi antrean.</span>
          </div>
        ) : (
          <div className="queue-list-scroll" ref={scrollRef}>
            <div
              className="queue-list-virtual"
              role="list"
              aria-label="Lagu dalam antrean"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const entry = upcoming[virtualRow.index]
                if (!entry) return null
                const style: CSSProperties = {
                  height: virtualRow.size,
                  transform: `translateY(${virtualRow.start}px)`,
                }
                const itemIndex = currentIndex + 1 + virtualRow.index

                return (
                  <div
                    className={`queue-virtual-row${dropTargetId === entry.id ? ' is-drop-target' : ''}${openMenuId === entry.id ? ' has-open-menu' : ''}`}
                    key={virtualRow.key}
                    role="listitem"
                    style={style}
                    draggable={!queueLoading}
                    onDragStart={(event) => handleDragStart(event, entry.id)}
                    onDragOver={(event) => {
                      event.preventDefault()
                      setDropTargetId(entry.id)
                    }}
                    onDrop={(event) => handleDrop(event, entry.id)}
                    onDragEnd={() => {
                      setDraggedEntryId(null)
                      setDropTargetId(null)
                    }}
                  >
                    <button
                      className="queue-track-button"
                      type="button"
                      aria-label={`Putar "${entry.track.title}"`}
                      disabled={queueLoading}
                      onClick={() => playQueueEntry(entry.id)}
                    >
                      <TrackArtwork
                        trackId={entry.track.id}
                        coverUrl={entry.track.cover_url}
                      />
                      <span className="queue-track-copy">
                        <span className="track-title">{entry.track.title}</span>
                        <span className="track-artist">{entry.track.artist}</span>
                      </span>
                    </button>
                    <details
                      className="queue-item-menu"
                      name="queue-entry-actions"
                      onToggle={(event) => {
                        setOpenMenuId(event.currentTarget.open ? entry.id : null)
                      }}
                    >
                      <summary
                        aria-label={`Aksi antrean untuk "${entry.track.title}"`}
                        title="Aksi antrean"
                      >
                        <Icon name="more" size={18} />
                      </summary>
                      <div className="queue-item-menu-content">
                        <button
                          type="button"
                          disabled={queueLoading || itemIndex === currentIndex + 1}
                          onClick={(event) => {
                            moveQueuedEntryBy(entry.id, -1)
                            event.currentTarget.closest('details')?.removeAttribute('open')
                          }}
                        >
                          <Icon name="up" size={16} />
                          Pindahkan ke atas
                        </button>
                        <button
                          type="button"
                          disabled={queueLoading || itemIndex === queue.entries.length - 1}
                          onClick={(event) => {
                            moveQueuedEntryBy(entry.id, 1)
                            event.currentTarget.closest('details')?.removeAttribute('open')
                          }}
                        >
                          <Icon name="down" size={16} />
                          Pindahkan ke bawah
                        </button>
                        <button
                          type="button"
                          disabled={queueLoading}
                          onClick={(event) => {
                            playNext(entry.track)
                            event.currentTarget.closest('details')?.removeAttribute('open')
                          }}
                        >
                          <Icon name="next" size={16} />
                          Putar berikutnya
                        </button>
                        <button
                          type="button"
                          disabled={queueLoading}
                          onClick={(event) => {
                            removeQueuedEntry(entry.id)
                            event.currentTarget.closest('details')?.removeAttribute('open')
                          }}
                        >
                          <Icon name="remove" size={16} />
                          Hapus dari antrean
                        </button>
                      </div>
                    </details>
                    <span className="queue-item-duration">
                      {formatDuration(entry.track.duration)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </dialog>
  )
}
