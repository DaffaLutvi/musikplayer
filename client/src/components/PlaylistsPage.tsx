import { useLibraryStore } from '../stores/libraryStore'
import type { Playlist } from '../types'
import { Icon } from './Icon'

interface PlaylistsPageProps {
  onCreatePlaylist: () => void
  onEditPlaylist: (playlist: Playlist) => void
  onDeletePlaylist: (playlist: Playlist) => void
}

export function PlaylistsPage({
  onCreatePlaylist,
  onEditPlaylist,
  onDeletePlaylist,
}: PlaylistsPageProps) {
  const playlists = useLibraryStore((state) => state.playlists)
  const loading = useLibraryStore((state) => state.playlistsLoading)
  const error = useLibraryStore((state) => state.playlistsError)
  const loadPlaylists = useLibraryStore((state) => state.loadPlaylists)

  return (
    <section className="library-view" aria-labelledby="playlists-title">
      <header className="library-heading">
        <div>
          <p className="eyebrow">KOLEKSI PRIBADI</p>
          <h1 id="playlists-title">Koleksi Saya</h1>
        </div>
        <button className="primary-button" type="button" onClick={onCreatePlaylist}>
          Buat playlist
        </button>
      </header>

      {loading && playlists.length === 0 && (
        <p className="collection-message" role="status" aria-live="polite">
          Memuat playlist...
        </p>
      )}
      {error && (
        <div className="collection-message" role="alert">
          <p>{error}</p>
          <button className="text-button" type="button" onClick={() => void loadPlaylists()}>
            Coba lagi
          </button>
        </div>
      )}
      {!loading && !error && playlists.length === 0 && (
        <div className="collection-message">
          <Icon name="collection" size={28} />
          <h2>Belum ada playlist</h2>
          <p>Buat playlist untuk mengelompokkan lagu pilihanmu.</p>
          <button className="text-button" type="button" onClick={onCreatePlaylist}>
            Buat playlist
          </button>
        </div>
      )}
      {playlists.length > 0 && (
        <div className="playlist-list" role="list" aria-label="Playlist">
          {playlists.map((playlist) => (
            <article className="playlist-list-item" key={playlist.id} role="listitem">
              <a className="playlist-list-link" href={`#playlist/${playlist.id}`}>
                <span className="playlist-list-icon"><Icon name="collection" /></span>
                <span className="playlist-list-copy">
                  <span className="playlist-list-name">{playlist.name}</span>
                  <span className="playlist-list-description">
                    {playlist.description || 'Tanpa deskripsi'}
                  </span>
                </span>
                <span className="playlist-list-count">{playlist.track_count} lagu</span>
              </a>
              <details className="playlist-list-menu">
                <summary aria-label={`Aksi playlist ${playlist.name}`} title="Aksi playlist">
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
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
