import { Icon } from './components/Icon'
import { PlayerBar } from './components/PlayerBar'
import { TrackLibrary } from './components/TrackLibrary'

function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#library" aria-label="[APP_NAME], kembali ke Beranda">
          [APP_NAME]
        </a>
        <LibraryNavigation />
      </aside>

      <main className="main-panel" id="library">
        <div className="mobile-topline">[APP_NAME]</div>
        <TrackLibrary />
      </main>

      <LibraryNavigation mobile />
      <PlayerBar />
    </div>
  )
}

function LibraryNavigation({ mobile = false }: { mobile?: boolean }) {
  // TODO: Wire the labeled navigation placeholders when those screens are implemented.
  return (
    <nav
      className={mobile ? 'mobile-navigation' : 'sidebar-navigation'}
      aria-label="Navigasi utama"
    >
      <a className="nav-item active" href="#library" aria-current="page">
        <span className="nav-item-label">
          <Icon name="home" />
          <span>Beranda</span>
        </span>
      </a>
      <button
        className="nav-item"
        type="button"
        aria-label="Cari, segera hadir"
        title="Segera hadir"
        disabled
      >
        <span className="nav-item-label">
          <Icon name="search" />
          <span>Cari</span>
        </span>
        <span className="nav-status">Segera hadir</span>
      </button>
      <button
        className="nav-item"
        type="button"
        aria-label="Koleksi Saya, segera hadir"
        title="Segera hadir"
        disabled
      >
        <span className="nav-item-label">
          <Icon name="collection" />
          <span>Koleksi Saya</span>
        </span>
        <span className="nav-status">Segera hadir</span>
      </button>
    </nav>
  )
}

export default App
