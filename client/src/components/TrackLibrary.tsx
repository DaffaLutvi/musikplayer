import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { fetchAllTracks, fetchTrackPage } from '../api'
import { usePlayerStore } from '../stores/playerStore'
import type { Track } from '../types'
import { Icon } from './Icon'
import { TrackRow } from './TrackRow'

const PAGE_SIZE = 50
const ROW_HEIGHT = 74

export function TrackLibrary({
  onCreatePlaylist,
}: {
  onCreatePlaylist: () => void
}) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [total, setTotal] = useState(0)
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [focusedTrackIndex, setFocusedTrackIndex] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackButtons = useRef(new Map<number, HTMLButtonElement>())
  const nextOffset = useRef(0)
  const hasMoreRef = useRef(true)
  const loadingRef = useRef(false)
  const activeRequest = useRef<AbortController | null>(null)
  const activeQueueRequest = useRef<AbortController | null>(null)
  const completeLibrary = useRef<Track[] | null>(null)
  const startFromContext = usePlayerStore((state) => state.startFromContext)
  const completeContextLoad = usePlayerStore((state) => state.completeContextLoad)
  const failContextLoad = usePlayerStore((state) => state.failContextLoad)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const queueLoading = usePlayerStore((state) => state.queueLoading)

  function playFromLibrary(track: Track) {
    activeQueueRequest.current?.abort()

    const completeTracks = completeLibrary.current
      ?? (tracks.length === total ? tracks : null)
    if (completeTracks) completeLibrary.current = completeTracks
    const sourceTracks = completeTracks ?? tracks
    const contextLoading = !completeTracks
    const version = startFromContext(
      track,
      sourceTracks,
      { type: 'library' },
      contextLoading,
    )
    if (!contextLoading) return

    const controller = new AbortController()
    activeQueueRequest.current = controller
    void fetchAllTracks(controller.signal)
      .then((allTracks) => {
        if (controller.signal.aborted) return
        completeLibrary.current = allTracks
        completeContextLoad(version, allTracks)
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return
        failContextLoad(
          version,
          requestError instanceof Error
            ? requestError.message
            : 'Kesalahan tidak diketahui saat memuat pustaka.',
        )
      })
      .finally(() => {
        if (activeQueueRequest.current === controller) {
          activeQueueRequest.current = null
        }
      })
  }

  const loadPage = useCallback(async (reset = false) => {
    if (loadingRef.current && !(reset && activeRequest.current?.signal.aborted)) return
    if (!reset && !hasMoreRef.current) return

    loadingRef.current = true
    const controller = new AbortController()
    activeRequest.current = controller
    const offset = reset ? 0 : nextOffset.current
    setError(null)
    if (offset === 0) setLoadingInitial(true)
    else setLoadingMore(true)

    try {
      const page = await fetchTrackPage(PAGE_SIZE, offset, controller.signal)
      if (controller.signal.aborted) return

      setTracks((currentTracks) => reset ? page.tracks : [...currentTracks, ...page.tracks])
      setTotal(page.total)
      nextOffset.current = offset + page.tracks.length
      const moreAvailable = page.tracks.length > 0 && nextOffset.current < page.total
      hasMoreRef.current = moreAvailable
      setHasMore(moreAvailable)
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Daftar lagu tidak dapat dimuat.',
        )
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null
        loadingRef.current = false
        setLoadingInitial(false)
        setLoadingMore(false)
      }
    }
  }, [])

  useEffect(() => {
    void loadPage(true)
    return () => {
      activeRequest.current?.abort()
      activeQueueRequest.current?.abort()
    }
  }, [loadPage])

  const virtualizer = useVirtualizer({
    count: tracks.length + (hasMore ? 1 : 0),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    getItemKey: (index) => tracks[index]?.id ?? `loading-${index}`,
  })
  const virtualRows = virtualizer.getVirtualItems()

  useEffect(() => {
    if (!hasMore || loadingInitial || loadingMore || error) return
    const lastRow = virtualRows[virtualRows.length - 1]
    if (lastRow && lastRow.index >= tracks.length - 8) void loadPage()
  }, [error, hasMore, loadPage, loadingInitial, loadingMore, tracks.length, virtualRows])

  function handleListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

    const firstVisibleIndex = virtualRows.find((row) => row.index < tracks.length)?.index ?? 0
    const focusedIndex = trackButtons.current.has(focusedTrackIndex)
      ? focusedTrackIndex
      : firstVisibleIndex
    const fromRow = event.target instanceof HTMLButtonElement
    const nextIndex = fromRow
      ? focusedIndex + (event.key === 'ArrowDown' ? 1 : -1)
      : focusedIndex
    const boundedIndex = Math.min(Math.max(nextIndex, 0), tracks.length - 1)

    event.preventDefault()
    setFocusedTrackIndex(boundedIndex)
    virtualizer.scrollToIndex(boundedIndex, { align: 'auto' })
    trackButtons.current.get(boundedIndex)?.focus()
  }

  return (
    <section className="library-view" aria-labelledby="library-title">
      <header className="library-heading">
        <div>
          <p className="eyebrow">PUSTAKA LOKAL</p>
          <h1 id="library-title">Semua lagu</h1>
        </div>
        <p className="library-count" role="status" aria-live="polite">
          {loadingInitial ? 'Memuat pustaka...' : `${total} lagu`}
        </p>
      </header>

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

        {loadingInitial && tracks.length === 0 ? (
          <div className="library-message" role="status" aria-live="polite">
            Memuat lagu...
          </div>
        ) : error && tracks.length === 0 ? (
          <div className="library-message" role="alert">
            <p>{error}</p>
            <button className="text-button" type="button" onClick={() => void loadPage(true)}>
              Coba lagi
            </button>
          </div>
        ) : tracks.length === 0 ? (
          <div className="library-message empty-state">
            <Icon name="collection" size={28} />
            <h2>Belum ada lagu di pustaka</h2>
            <p>Atur MUSIC_DIR di server/.env, lalu pindai ulang folder musik.</p>
          </div>
        ) : (
          <div
            className="track-list-scroll"
            ref={scrollRef}
            role="region"
            aria-label="Daftar lagu"
            tabIndex={0}
            onKeyDown={handleListKeyDown}
          >
            <div
              className="track-list-virtual"
              role="list"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualRows.map((virtualRow) => {
                const track = tracks[virtualRow.index]
                const style: CSSProperties = {
                  height: virtualRow.size,
                  transform: `translateY(${virtualRow.start}px)`,
                }

                if (!track) {
                  return (
                    <div className="virtual-row" key={virtualRow.key} style={style}>
                      {error ? (
                        <div className="page-retry" role="alert">
                          <span>{error}</span>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => void loadPage()}
                          >
                            Coba lagi
                          </button>
                        </div>
                      ) : (
                        <p className="loading-more" role="status" aria-live="polite">
                          Memuat lagu berikutnya...
                        </p>
                      )}
                    </div>
                  )
                }

                return (
                  <div
                    className="virtual-row"
                    key={virtualRow.key}
                    role="listitem"
                    aria-posinset={virtualRow.index + 1}
                    aria-setsize={total}
                    style={style}
                  >
                    <TrackRow
                      track={track}
                      index={virtualRow.index}
                      tabIndex={focusedTrackIndex === virtualRow.index ? 0 : -1}
                      buttonRef={(button) => {
                        if (button) trackButtons.current.set(virtualRow.index, button)
                        else trackButtons.current.delete(virtualRow.index)
                      }}
                      queueLoading={queueLoading}
                      onPlay={() => playFromLibrary(track)}
                      onAddToQueue={() => addToQueue(track)}
                      onFocus={() => setFocusedTrackIndex(virtualRow.index)}
                      onCreatePlaylist={onCreatePlaylist}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
