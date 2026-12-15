import { useEffect, useState } from 'react'
import { useLibraryStore } from './stores/libraryStore'
import type { Playlist } from './types'
import { Icon } from './components/Icon'
import { LikedSongsPage } from './components/LikedSongsPage'
import { PlayerBar } from './components/PlayerBar'
import { PlaylistDialog } from './components/PlaylistDialog'
import type { PlaylistDialogMode } from './components/PlaylistDialog'
import { PlaylistPage } from './components/PlaylistPage'
import { PlaylistsPage } from './components/PlaylistsPage'
import { SearchPage } from './components/SearchPage'
import { TrackLibrary } from './components/TrackLibrary'

type Route =
  | { type: 'library' }
  | { type: 'search' }
  | { type: 'liked' }
  | { type: 'playlists' }
  | { type: 'playlist'; playlistId: number }

interface DialogRequest {
  mode: PlaylistDialogMode
  playlist?: Playlist
}

function getRoute(hash: string): Route {
  if (hash === '#search') return { type: 'search' }
  if (hash === '#liked') return { type: 'liked' }
  if (hash === '#playlists') return { type: 'playlists' }
  const playlistMatch = /^#playlist\/([1-9]\d*)$/.exec(hash)
  if (playlistMatch?.[1]) {
    const playlistId = Number(playlistMatch[1])
    if (Number.isSafeInteger(playlistId)) return { type: 'playlist', playlistId }
  }
  return { type: 'library' }
}

function App() {
  const [hash, setHash] = useState(window.location.hash || '#library')
  const [dialog, setDialog] = useState<DialogRequest | null>(null)
  const loadPlaylists = useLibraryStore((state) => state.loadPlaylists)
  const route = getRoute(hash)

  useEffect(() => {
    function handleHashChange() {
      setHash(window.location.hash || '#library')
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadPlaylists(controller.signal)
    return () => controller.abort()
  }, [loadPlaylists])

  function openDialog(mode: PlaylistDialogMode, playlist?: Playlist) {
    setDialog({ mode, playlist })
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati ke konten</a>
      <aside className="sidebar">
        <a className="brand" href="#library" aria-label="[APP_NAME], kembali ke Beranda">
          [APP_NAME]
        </a>
        <PrimaryNavigation route={route} />
        <PlaylistNavigation
          route={route}
          onCreate={() => openDialog('create')}
          onEdit={(playlist) => openDialog('edit', playlist)}
          onDelete={(playlist) => openDialog('delete', playlist)}
        />
      </aside>

      <main className="main-panel" id="main-content" tabIndex={-1}>
        <div className="mobile-topline">[APP_NAME]</div>
        {route.type === 'library' && (
          <TrackLibrary onCreatePlaylist={() => openDialog('create')} />
        )}
        {route.type === 'search' && (
          <SearchPage onCreatePlaylist={() => openDialog('create')} />
        )}
        {route.type === 'liked' && (
          <LikedSongsPage onCreatePlaylist={() => openDialog('create')} />
        )}
        {route.type === 'playlists' && (
          <PlaylistsPage
            onCreatePlaylist={() => openDialog('create')}
            onEditPlaylist={(playlist) => openDialog('edit', playlist)}
            onDeletePlaylist={(playlist) => openDialog('delete', playlist)}
          />
        )}
        {route.type === 'playlist' && (
          <PlaylistPage
            playlistId={route.playlistId}
            onCreatePlaylist={() => openDialog('create')}
            onEditPlaylist={(playlist) => openDialog('edit', playlist)}
            onDeletePlaylist={(playlist) => openDialog('delete', playlist)}
          />
        )}
      </main>

      <MobileNavigation route={route} />
      <PlayerBar />
      <PlaylistDialog
        mode={dialog?.mode ?? null}
        playlist={dialog?.playlist}
        onClose={() => setDialog(null)}
        onComplete={() => {
          if (
            dialog?.mode === 'delete' &&
            route.type === 'playlist' &&
            dialog.playlist?.id === route.playlistId
          ) {
            window.location.hash = '#playlists'
          }
        }}
      />
    </div>
  )
}

function PrimaryNavigation({ route }: { route: Route }) {
  const links = [
    { href: '#library', label: 'Beranda', icon: 'home', active: route.type === 'library' },
    { href: '#search', label: 'Cari', icon: 'search', active: route.type === 'search' },
    { href: '#liked', label: 'Lagu yang Disukai', icon: 'heart', active: route.type === 'liked' },
    {
      href: '#playlists',
      label: 'Koleksi Saya',
      icon: 'collection',
      active: route.type === 'playlists' || route.type === 'playlist',
    },
  ] as const

  return (
    <nav className="sidebar-navigation" aria-label="Navigasi utama">
      {links.map((link) => (
        <a
          className={`nav-item${link.active ? ' active' : ''}`}
          key={link.href}
          href={link.href}
          aria-current={link.active ? 'page' : undefined}
        >
          <span className="nav-item-label">
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </span>
        </a>
      ))}
    </nav>
  )
}

function PlaylistNavigation({
  route,
  onCreate,
  onEdit,
  onDelete,
}: {
  route: Route
  onCreate: () => void
  onEdit: (playlist: Playlist) => void
  onDelete: (playlist: Playlist) => void
}) {
  const playlists = useLibraryStore((state) => state.playlists)
  const loading = useLibraryStore((state) => state.playlistsLoading)
  const error = useLibraryStore((state) => state.playlistsError)
  const loadPlaylists = useLibraryStore((state) => state.loadPlaylists)

  return (
    <section className="sidebar-playlists" aria-labelledby="sidebar-playlists-title">
      <div className="sidebar-playlists-heading">
        <h2 id="sidebar-playlists-title">Playlist</h2>
        <button
          className="icon-button sidebar-create-playlist"
          type="button"
          aria-label="Buat playlist"
          title="Buat playlist"
          onClick={onCreate}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
      {loading && playlists.length === 0 && (
        <p className="sidebar-playlist-status" role="status">Memuat playlist...</p>
      )}
      {error && (
        <div className="sidebar-playlist-error" role="alert">
          <span>Playlist gagal dimuat.</span>
          <button type="button" onClick={() => void loadPlaylists()}>Coba lagi</button>
        </div>
      )}
      {!loading && !error && playlists.length === 0 && (
        <p className="sidebar-playlist-status">Belum ada playlist.</p>
      )}
      <div className="sidebar-playlist-list">
        {playlists.map((playlist) => {
          const active = route.type === 'playlist' && route.playlistId === playlist.id
          return (
            <div className={`sidebar-playlist-row${active ? ' active' : ''}`} key={playlist.id}>
              <a
                href={`#playlist/${playlist.id}`}
                aria-current={active ? 'page' : undefined}
                title={playlist.name}
              >
                <span className="sidebar-playlist-name">{playlist.name}</span>
                <span className="sidebar-playlist-count">{playlist.track_count}</span>
              </a>
              <details className="sidebar-playlist-menu">
                <summary aria-label={`Aksi playlist ${playlist.name}`}>
                  <Icon name="more" size={16} />
                </summary>
                <div className="track-playlist-menu-content">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.currentTarget.closest('details')?.removeAttribute('open')
                      onEdit(playlist)
                    }}
                  >
                    Ubah playlist
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.currentTarget.closest('details')?.removeAttribute('open')
                      onDelete(playlist)
                    }}
                  >
                    Hapus playlist
                  </button>
                </div>
              </details>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function MobileNavigation({ route }: { route: Route }) {
  const links = [
    { href: '#library', label: 'Beranda', icon: 'home', active: route.type === 'library' },
    { href: '#search', label: 'Cari', icon: 'search', active: route.type === 'search' },
    { href: '#liked', label: 'Disukai', icon: 'heart', active: route.type === 'liked' },
    {
      href: '#playlists',
      label: 'Koleksi',
      icon: 'collection',
      active: route.type === 'playlists' || route.type === 'playlist',
    },
  ] as const

  return (
    <nav className="mobile-navigation" aria-label="Navigasi utama">
      {links.map((link) => (
        <a
          className={`nav-item${link.active ? ' active' : ''}`}
          key={link.href}
          href={link.href}
          aria-current={link.active ? 'page' : undefined}
        >
          <span className="nav-item-label">
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </span>
        </a>
      ))}
    </nav>
  )
}

export default App
