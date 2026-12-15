import { useEffect, useRef, useState } from 'react'
import { fetchTrackPage } from '../api'
import { playFromLibrary } from '../playback'
import type { Track } from '../types'
import { Icon } from './Icon'
import { TrackResults } from './TrackResults'

const SEARCH_PAGE_SIZE = 100

export function SearchPage({ onCreatePlaylist }: { onCreatePlaylist: () => void }) {
  const [query, setQuery] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const activeRequest = useRef<AbortController | null>(null)
  const requestVersion = useRef(0)
  const normalizedQuery = query.trim()

  useEffect(() => {
    const version = ++requestVersion.current
    activeRequest.current?.abort()
    setTracks([])
    setTotal(0)
    setError(null)
    setLoadingMore(false)
    if (!normalizedQuery) {
      setLoading(false)
      setLoadingMore(false)
      return
    }

    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    const timeout = window.setTimeout(() => {
      void fetchTrackPage(SEARCH_PAGE_SIZE, 0, controller.signal, normalizedQuery)
        .then((page) => {
          if (controller.signal.aborted || version !== requestVersion.current) return
          setTracks(page.tracks)
          setTotal(page.total)
        })
        .catch((requestError: unknown) => {
          if (!controller.signal.aborted && version === requestVersion.current) {
            setError(requestError instanceof Error
              ? requestError.message
              : 'Pencarian tidak dapat dimuat.')
          }
        })
        .finally(() => {
          if (!controller.signal.aborted && version === requestVersion.current) {
            setLoading(false)
          }
        })
    }, 300)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
      activeRequest.current?.abort()
      requestVersion.current += 1
    }
  }, [normalizedQuery, retry])

  async function loadMore() {
    if (loadingMore || loading || tracks.length >= total || !normalizedQuery) return
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    const version = requestVersion.current
    setLoadingMore(true)
    setError(null)
    try {
      const page = await fetchTrackPage(
        SEARCH_PAGE_SIZE,
        tracks.length,
        controller.signal,
        normalizedQuery,
      )
      if (controller.signal.aborted || version !== requestVersion.current) return
      setTracks((currentTracks) => [...currentTracks, ...page.tracks])
      setTotal(page.total)
    } catch (requestError) {
      if (!controller.signal.aborted && version === requestVersion.current) {
        setError(requestError instanceof Error
          ? requestError.message
          : 'Hasil berikutnya tidak dapat dimuat.')
      }
    } finally {
      if (!controller.signal.aborted && version === requestVersion.current) {
        setLoadingMore(false)
      }
    }
  }

  return (
    <section className="library-view" aria-labelledby="search-title">
      <header className="library-heading">
        <div>
          <p className="eyebrow">CARI DI PUSTAKA</p>
          <h1 id="search-title">Cari lagu</h1>
        </div>
        {normalizedQuery && !loading && (
          <p className="library-count" role="status" aria-live="polite">
            {total} hasil
          </p>
        )}
      </header>

      <label className="search-visible-label" htmlFor="track-search">
        Cari judul, artis, atau album
      </label>
      <div className="search-field">
        <Icon name="search" />
        <input
          id="track-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder="Ketik kata kunci"
        />
      </div>

      {loading && (
        <p className="collection-message" role="status" aria-live="polite">
          Mencari lagu...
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
      {!loading && !error && !normalizedQuery && (
        <p className="collection-message">Ketik judul, artis, atau album untuk mencari.</p>
      )}
      {!loading && !error && normalizedQuery && tracks.length === 0 && (
        <p className="collection-message" role="status">
          Tidak ada hasil untuk "{normalizedQuery}".
        </p>
      )}
      {tracks.length > 0 && (
        <>
          <TrackResults
            tracks={tracks}
            total={total}
            onPlay={(track) => playFromLibrary(track, tracks)}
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
              {loadingMore ? 'Memuat hasil...' : 'Muat lebih banyak'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
