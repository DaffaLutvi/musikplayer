import { create } from 'zustand'
import {
  addTrackToPlaylist as addTrackToPlaylistRequest,
  createPlaylist as createPlaylistRequest,
  deletePlaylist as deletePlaylistRequest,
  fetchPlaylist,
  fetchPlaylists,
  removeTrackFromPlaylist as removeTrackFromPlaylistRequest,
  reorderPlaylistTracks as reorderPlaylistTracksRequest,
  setTrackLiked,
  updatePlaylist as updatePlaylistRequest,
} from '../api'
import type { Playlist, Track } from '../types'
import { usePlayerStore } from './playerStore'

interface LibraryState {
  playlists: Playlist[]
  playlistsLoading: boolean
  playlistsError: string | null
  playlistTracks: Record<number, Track[]>
  likedOverrides: Record<number, boolean>
  likePending: Record<number, boolean>
  setLikedState: (trackId: number, isLiked: boolean) => void
  loadPlaylists: (signal?: AbortSignal) => Promise<void>
  loadPlaylist: (playlistId: number, signal?: AbortSignal) => Promise<Track[]>
  createPlaylist: (name: string, description: string) => Promise<void>
  updatePlaylist: (
    playlistId: number,
    name: string,
    description: string,
  ) => Promise<void>
  deletePlaylist: (playlistId: number) => Promise<void>
  toggleLike: (track: Track) => Promise<boolean>
  addTrackToPlaylist: (playlistId: number, track: Track) => Promise<boolean>
  removeTrackFromPlaylist: (playlistId: number, trackId: number) => Promise<boolean>
  reorderPlaylistTracks: (playlistId: number, trackIds: number[]) => Promise<boolean>
}

let playlistsRequestVersion = 0

function showError(message: string): void {
  usePlayerStore.getState().showToast(message)
}

function updatePlaylistCount(
  playlists: Playlist[],
  playlistId: number,
  change: number,
): Playlist[] {
  return playlists.map((playlist) => playlist.id === playlistId
    ? { ...playlist, track_count: Math.max(0, playlist.track_count + change) }
    : playlist)
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function updatePlayerTrackLike(trackId: number, isLiked: boolean): void {
  usePlayerStore.setState((state) => ({
    currentTrack: state.currentTrack?.id === trackId
      ? { ...state.currentTrack, is_liked: isLiked }
      : state.currentTrack,
    queue: {
      ...state.queue,
      entries: state.queue.entries.map((entry) => entry.track.id === trackId
        ? { ...entry, track: { ...entry.track, is_liked: isLiked } }
        : entry),
    },
  }))
}

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  playlists: [],
  playlistsLoading: false,
  playlistsError: null,
  playlistTracks: {},
  likedOverrides: {},
  likePending: {},

  setLikedState(trackId, isLiked) {
    set((state) => ({
      likedOverrides: { ...state.likedOverrides, [trackId]: isLiked },
    }))
    updatePlayerTrackLike(trackId, isLiked)
  },

  async loadPlaylists(signal) {
    const version = ++playlistsRequestVersion
    set({ playlistsLoading: true, playlistsError: null })
    try {
      const playlists = await fetchPlaylists(signal)
      if (!signal?.aborted && version === playlistsRequestVersion) set({ playlists })
    } catch (error) {
      if (signal?.aborted || version !== playlistsRequestVersion) return
      const message = getErrorMessage(error, 'Playlist tidak dapat dimuat.')
      set({ playlistsError: message })
    } finally {
      if (!signal?.aborted && version === playlistsRequestVersion) {
        set({ playlistsLoading: false })
      }
    }
  },

  async loadPlaylist(playlistId, signal) {
    const detail = await fetchPlaylist(playlistId, signal)
    if (signal?.aborted) return []
    set((state) => ({
      playlists: state.playlists.some((playlist) => playlist.id === playlistId)
        ? state.playlists.map((playlist) => playlist.id === playlistId
          ? detail.playlist
          : playlist)
        : [...state.playlists, detail.playlist],
      playlistsError: null,
      playlistTracks: {
        ...state.playlistTracks,
        [playlistId]: detail.tracks,
      },
    }))
    return detail.tracks
  },

  async createPlaylist(name, description) {
    const playlist = await createPlaylistRequest({ name, description })
    playlistsRequestVersion += 1
    set((state) => ({
      playlists: [...state.playlists, playlist]
        .sort((left, right) => left.name.localeCompare(right.name)),
      playlistsLoading: false,
      playlistsError: null,
    }))
  },

  async updatePlaylist(playlistId, name, description) {
    const playlist = await updatePlaylistRequest(playlistId, { name, description })
    playlistsRequestVersion += 1
    set((state) => ({
      playlists: state.playlists
        .map((current) => current.id === playlistId ? playlist : current)
        .sort((left, right) => left.name.localeCompare(right.name)),
      playlistsLoading: false,
      playlistsError: null,
    }))
  },

  async deletePlaylist(playlistId) {
    await deletePlaylistRequest(playlistId)
    playlistsRequestVersion += 1
    set((state) => {
      const playlistTracks = { ...state.playlistTracks }
      delete playlistTracks[playlistId]
      return {
        playlists: state.playlists.filter((playlist) => playlist.id !== playlistId),
        playlistTracks,
        playlistsLoading: false,
        playlistsError: null,
      }
    })
  },

  async toggleLike(track) {
    const state = get()
    if (state.likePending[track.id]) return false
    const previous = state.likedOverrides[track.id] ?? track.is_liked ?? false
    const next = !previous
    set((current) => ({
      likedOverrides: { ...current.likedOverrides, [track.id]: next },
      likePending: { ...current.likePending, [track.id]: true },
    }))

    try {
      await setTrackLiked(track.id, next)
      updatePlayerTrackLike(track.id, next)
      return true
    } catch (error) {
      set((current) => ({
        likedOverrides: { ...current.likedOverrides, [track.id]: previous },
      }))
      showError(`Status suka tidak dapat diperbarui. ${getErrorMessage(error, 'Coba lagi nanti.')}`)
      return false
    } finally {
      set((current) => {
        const likePending = { ...current.likePending }
        delete likePending[track.id]
        return { likePending }
      })
    }
  },

  async addTrackToPlaylist(playlistId, track) {
    const state = get()
    const previousTracks = state.playlistTracks[playlistId]
    if (previousTracks?.some((candidate) => candidate.id === track.id)) {
      showError(`"${track.title}" sudah ada di playlist.`)
      return false
    }
    set((current) => ({
      playlists: updatePlaylistCount(current.playlists, playlistId, 1),
      playlistTracks: previousTracks
        ? {
            ...current.playlistTracks,
            [playlistId]: [...previousTracks, track],
          }
        : current.playlistTracks,
    }))

    try {
      const added = await addTrackToPlaylistRequest(playlistId, track.id)
      if (!added) {
        set((current) => ({
          playlists: updatePlaylistCount(current.playlists, playlistId, -1),
          playlistTracks: current.playlistTracks[playlistId]
            ? {
                ...current.playlistTracks,
                [playlistId]: current.playlistTracks[playlistId]
                  .filter((candidate) => candidate.id !== track.id),
              }
            : current.playlistTracks,
        }))
      }
      return added
    } catch (error) {
      set((current) => ({
        playlists: updatePlaylistCount(current.playlists, playlistId, -1),
        playlistTracks: current.playlistTracks[playlistId]
          ? {
              ...current.playlistTracks,
              [playlistId]: current.playlistTracks[playlistId]
                .filter((candidate) => candidate.id !== track.id),
            }
          : current.playlistTracks,
      }))
      showError(`Lagu tidak dapat ditambahkan ke playlist. ${getErrorMessage(error, 'Coba lagi nanti.')}`)
      return false
    }
  },

  async removeTrackFromPlaylist(playlistId, trackId) {
    const state = get()
    const previousTracks = state.playlistTracks[playlistId]
    if (!previousTracks?.some((track) => track.id === trackId)) return false
    const nextTracks = previousTracks.filter((track) => track.id !== trackId)
    set((current) => ({
      playlists: updatePlaylistCount(current.playlists, playlistId, -1),
      playlistTracks: { ...current.playlistTracks, [playlistId]: nextTracks },
    }))

    try {
      await removeTrackFromPlaylistRequest(playlistId, trackId)
      return true
    } catch (error) {
      set((current) => ({
        playlists: updatePlaylistCount(current.playlists, playlistId, 1),
        playlistTracks: { ...current.playlistTracks, [playlistId]: previousTracks },
      }))
      showError(`Lagu tidak dapat dihapus dari playlist. ${getErrorMessage(error, 'Coba lagi nanti.')}`)
      return false
    }
  },

  async reorderPlaylistTracks(playlistId, trackIds) {
    const previousTracks = get().playlistTracks[playlistId]
    if (!previousTracks || previousTracks.length !== trackIds.length) return false
    const tracksById = new Map(previousTracks.map((track) => [track.id, track]))
    const reorderedTracks = trackIds
      .map((trackId) => tracksById.get(trackId))
      .filter((track): track is Track => track !== undefined)
    if (reorderedTracks.length !== previousTracks.length) return false
    set((state) => ({
      playlistTracks: { ...state.playlistTracks, [playlistId]: reorderedTracks },
    }))

    try {
      await reorderPlaylistTracksRequest(playlistId, trackIds)
      return true
    } catch (error) {
      set((state) => ({
        playlistTracks: { ...state.playlistTracks, [playlistId]: previousTracks },
      }))
      showError(`Urutan playlist tidak dapat disimpan. ${getErrorMessage(error, 'Coba lagi nanti.')}`)
      return false
    }
  },
}))
