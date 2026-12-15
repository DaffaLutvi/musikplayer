import { fetchAllTracks } from './api'
import type { Track } from './types'
import { usePlayerStore } from './stores/playerStore'

let activeLibraryLoad: AbortController | null = null

export function playFromLibrary(track: Track, visibleTracks: Track[]): void {
  activeLibraryLoad?.abort()
  const controller = new AbortController()
  activeLibraryLoad = controller
  const player = usePlayerStore.getState()
  const version = player.startFromContext(
    track,
    visibleTracks,
    { type: 'library' },
    true,
  )

  void fetchAllTracks(controller.signal)
    .then((tracks) => {
      if (!controller.signal.aborted) {
        usePlayerStore.getState().completeContextLoad(version, tracks)
      }
    })
    .catch((error: unknown) => {
      if (controller.signal.aborted) return
      usePlayerStore.getState().failContextLoad(
        version,
        error instanceof Error ? error.message : 'Kesalahan tidak diketahui saat memuat pustaka.',
      )
    })
    .finally(() => {
      if (activeLibraryLoad === controller) activeLibraryLoad = null
    })
}
