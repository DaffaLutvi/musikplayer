import { useEffect, useRef, useState } from 'react'
import { fetchLikedTrackPage } from '../api'
import { playFromLibrary } from '../playback'
import { useLibraryStore } from '../stores/libraryStore'
import type { Track } from '../types'
import { TrackResults } from './TrackResults'

const PAGE_SIZE = 100

export function LikedSongsPage({ onCreatePlaylist }: { onCreatePlaylist: () => void }) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const activeRequest = useRef<AbortController | null>(null)
  const likedOverrides = useLibraryStore((state) => state.likedOverrides)
  const likePending = useLibraryStore((state) => state.likePending)
  const visibleTracks = tracks.filter((track) =>
    (likedOverrides[track.id] ?? track.is_liked ?? true) !== false)
  const hiddenCount = tracks.length - visibleTracks.length

  useEffect(() => {
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setError(null)
    void fetchLikedTrackPage(PAGE_SIZE, 0, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setTracks(page.tracks)
        setTotal(page.total)
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Lagu yang disukai tidak dapat dimuat.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => {
      controller.abort()
      activeRequest.current?.abort()
    }
  }, [retry])

  useEffect(() => {
    const removedIds = tracks
      .filter((track) => likedOverrides[track.id] === false && !likePending[track.id])
      .map((track) => track.id)
    if (removedIds.length === 0) return
    const removed = new Set(removedIds)
    setTracks((currentTracks) => currentTracks.filter((track) => !removed.has(track.id)))
    setTotal((currentTotal) => Math.max(0, currentTotal - removed.size))
  }, [likePending, likedOverrides, tracks])

  async function loadMore() {
    if (loading || loadingMore || tracks.length >= total) return
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoadingMore(true)
    setError(null)
    try {
      const page = await fetchLikedTrackPage(PAGE_SIZE, tracks.length, controller.signal)
      if (controller.signal.aborted) return
      setTracks((currentTracks) => [...currentTracks, ...page.tracks])
      setTotal(page.total)
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(requestError instanceof Error
          ? requestError.message
          : 'Lagu berikutnya tidak dapat dimuat.')
      }
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false)
    }
  }

  return (
    <section className="library-view" aria-labelledby="liked-title">
      <header className="library-heading">
        <div>
          <p className="eyebrow">KOLEKSI PRIBADI</p>
          <h1 id="liked-title">Lagu yang Disukai</h1>
        </div>
        {!loading && (
          <p className="library-count" role="status" aria-live="polite">
            {Math.max(0, total - hiddenCount)} lagu
          </p>
        )}
      </header>

      {loading && tracks.length === 0 && (
        <p className="collection-message" role="status" aria-live="polite">
          Memuat lagu yang disukai...
        </p>
      )}
      {error && (
        <div className="collection-message" role="alert">
          <p>{error}</p>
          <button className="text-button" type="button" onClick={() => setRetry((count) => count + 1)}>
            Coba lagi
          </button>
        </div>
      )}
      {!loading && !error && visibleTracks.length === 0 && (
        <div className="collection-message">
          <h2>Belum ada lagu yang disukai</h2>
          <p>Tekan ikon hati pada lagu untuk menyimpannya di sini.</p>
        </div>
      )}
      {visibleTracks.length > 0 && (
        <>
          <TrackResults
            tracks={visibleTracks}
            total={total}
            onPlay={(track) => playFromLibrary(track, visibleTracks)}
            onCreatePlaylist={onCreatePlaylist}
          />
          {error && <p className="collection-inline-error" role="alert">{error}</p>}
          {tracks.length < total && (
            <button
              className="text-button load-more-button"
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? 'Memuat lagu...' : 'Muat lebih banyak'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
