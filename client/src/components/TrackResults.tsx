import { useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { usePlayerStore } from '../stores/playerStore'
import type { Track } from '../types'
import { TrackRow } from './TrackRow'

interface TrackResultsProps {
  tracks: Track[]
  total: number
  onPlay: (track: Track) => void
  onCreatePlaylist: () => void
  onRemoveFromPlaylist?: (trackId: number) => void
  onReorder?: (sourceTrackId: number, targetTrackId: number) => void
  onMoveTrack?: (trackId: number, direction: -1 | 1) => void
}

export function TrackResults({
  tracks,
  total,
  onPlay,
  onCreatePlaylist,
  onRemoveFromPlaylist,
  onReorder,
  onMoveTrack,
}: TrackResultsProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [draggedTrackId, setDraggedTrackId] = useState<number | null>(null)
  const [dropTargetId, setDropTargetId] = useState<number | null>(null)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const queueLoading = usePlayerStore((state) => state.queueLoading)
  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 74,
    overscan: 8,
    getItemKey: (index) => tracks[index]?.id ?? index,
  })

  function handleDragStart(event: DragEvent<HTMLDivElement>, trackId: number) {
    setDraggedTrackId(trackId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(trackId))
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetTrackId: number) {
    event.preventDefault()
    const rawSourceId = event.dataTransfer.getData('text/plain')
    const sourceTrackId = rawSourceId ? Number(rawSourceId) : draggedTrackId
    if (
      Number.isSafeInteger(sourceTrackId) &&
      sourceTrackId !== null &&
      sourceTrackId !== targetTrackId
    ) {
      onReorder?.(sourceTrackId, targetTrackId)
    }
    setDraggedTrackId(null)
    setDropTargetId(null)
  }

  return (
    <div className="track-table">
      <div className="track-table-head" aria-hidden="true">
        <span>#</span>
        <span>Judul lagu</span>
        <span className="album-column">Album</span>
        <span className="duration-column">Durasi</span>
        <span className="track-action-heading" />
        <span className="track-action-heading" />
        <span className="track-action-heading" />
      </div>
      {tracks.length === 0 ? null : (
        <div
          className="track-list-scroll"
          ref={scrollRef}
          role="region"
          aria-label="Hasil lagu"
          tabIndex={0}
        >
          <div
            className="track-list-virtual"
            role="list"
            aria-label="Daftar lagu"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const track = tracks[virtualRow.index]
              if (!track) return null
              const style: CSSProperties = {
                height: virtualRow.size,
                transform: `translateY(${virtualRow.start}px)`,
              }
              const index = virtualRow.index
              const sortable = Boolean(onReorder)

              return (
                <div
                  className={`virtual-row${dropTargetId === track.id ? ' is-drop-target' : ''}`}
                  key={virtualRow.key}
                  role="listitem"
                  aria-posinset={index + 1}
                  aria-setsize={total}
                  style={style}
                  draggable={sortable}
                  onDragStart={(event) => handleDragStart(event, track.id)}
                  onDragOver={(event) => {
                    if (!sortable) return
                    event.preventDefault()
                    setDropTargetId(track.id)
                  }}
                  onDrop={(event) => handleDrop(event, track.id)}
                  onDragEnd={() => {
                    setDraggedTrackId(null)
                    setDropTargetId(null)
                  }}
                >
                  <TrackRow
                    track={track}
                    index={index}
                    style={{ height: '100%' }}
                    queueLoading={queueLoading}
                    onPlay={() => onPlay(track)}
                    onAddToQueue={() => addToQueue(track)}
                    onCreatePlaylist={onCreatePlaylist}
                    onRemoveFromPlaylist={
                      onRemoveFromPlaylist
                        ? () => onRemoveFromPlaylist(track.id)
                        : undefined
                    }
                    onMoveUp={onMoveTrack ? () => onMoveTrack(track.id, -1) : undefined}
                    onMoveDown={onMoveTrack ? () => onMoveTrack(track.id, 1) : undefined}
                    canMoveUp={index > 0}
                    canMoveDown={index < tracks.length - 1}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
