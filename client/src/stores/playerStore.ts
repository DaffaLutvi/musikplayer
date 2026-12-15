import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Track } from '../types'
import {
  clearUpcoming,
  currentQueueIndex,
  insertNext,
  moveUpcoming,
  moveUpcomingBy,
  nextQueueIndex,
  previousQueueIndex,
  removeUpcoming,
  shuffleUpcoming,
} from './playerQueue'
import type { PlaybackQueue, QueueContext, QueueEntry, RepeatMode } from './playerQueue'

interface PlayerState {
  currentTrack: Track | null
  isPlaying: boolean
  position: number
  duration: number
  volume: number
  queue: PlaybackQueue
  queueLoading: boolean
  queueLoadVersion: number
  shuffle: boolean
  repeat: RepeatMode
  toastMessage: string | null
  startFromContext: (
    track: Track,
    tracks: Track[],
    context: QueueContext,
    contextLoading: boolean,
  ) => number
  completeContextLoad: (version: number, tracks: Track[]) => void
  failContextLoad: (version: number, message: string) => void
  playQueueEntry: (entryId: string, shouldPlay?: boolean) => void
  addToQueue: (track: Track) => void
  playNext: (track: Track) => void
  removeQueuedEntry: (entryId: string) => void
  moveQueuedEntry: (entryId: string, targetEntryId: string) => void
  moveQueuedEntryBy: (entryId: string, direction: -1 | 1) => void
  clearQueue: () => void
  nextTrack: (autoAdvance?: boolean, ignoreRepeatOne?: boolean) => void
  previousTrack: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  togglePlayback: () => Promise<void>
  seek: (position: number) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  showToast: (message: string) => void
  dismissToast: () => void
  restoreAudio: () => void
}

type PersistedPlayerState = Pick<
  PlayerState,
  'queue' | 'currentTrack' | 'position' | 'volume' | 'shuffle' | 'repeat'
>

const audioElement = new Audio()
audioElement.preload = 'metadata'
audioElement.volume = 0.75

let lastAudibleVolume = audioElement.volume
let playbackVersion = 0
let failedPlaybackVersion = -1
let isRestoringPlayback = false
let queueEntrySequence = 0
let toastTimer: ReturnType<typeof setTimeout> | undefined

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTrack(value: unknown): value is Track {
  return isRecord(value)
    && typeof value.id === 'number'
    && Number.isSafeInteger(value.id)
    && typeof value.title === 'string'
    && typeof value.artist === 'string'
    && (typeof value.album === 'string' || value.album === null)
    && typeof value.duration === 'number'
    && Number.isFinite(value.duration)
    && (typeof value.track_no === 'number' || value.track_no === null)
    && (typeof value.year === 'number' || value.year === null)
    && (typeof value.cover_url === 'string' || value.cover_url === null)
    && (value.is_liked === undefined || typeof value.is_liked === 'boolean')
}

function isQueueContext(value: unknown): value is QueueContext | null {
  if (value === null) return true
  if (!isRecord(value)) return false
  if (value.type === 'library') return true
  return value.type === 'playlist'
    && typeof value.playlistId === 'number'
    && Number.isSafeInteger(value.playlistId)
    && typeof value.name === 'string'
}

function isPlaybackQueue(value: unknown): value is PlaybackQueue {
  if (
    !isRecord(value)
    || !Array.isArray(value.entries)
    || !(value.currentEntryId === null || typeof value.currentEntryId === 'string')
    || !isQueueContext(value.context)
  ) {
    return false
  }
  const entries = value.entries
  const validEntries = entries.every((entry) =>
    isRecord(entry)
      && typeof entry.id === 'string'
      && (entry.source === 'context' || entry.source === 'manual')
      && isTrack(entry.track),
  )
  return validEntries
    && (
      value.currentEntryId === null
      || entries.some((entry) => isRecord(entry) && entry.id === value.currentEntryId)
    )
}

function isPersistedPlayerState(value: unknown): value is PersistedPlayerState {
  if (
    !isRecord(value)
    || !isPlaybackQueue(value.queue)
  ) {
    return false
  }
  const queue = value.queue
  if (
    !(value.currentTrack === null || isTrack(value.currentTrack))
    || typeof value.position !== 'number'
    || !Number.isFinite(value.position)
    || value.position < 0
    || typeof value.volume !== 'number'
    || !Number.isFinite(value.volume)
    || value.volume < 0
    || value.volume > 1
    || typeof value.shuffle !== 'boolean'
    || (value.repeat !== 'off' && value.repeat !== 'all' && value.repeat !== 'one')
  ) {
    return false
  }
  if (queue.currentEntryId === null) return value.currentTrack === null
  const activeEntry = queue.entries.find((entry) =>
    entry.id === queue.currentEntryId,
  )
  return isRecord(activeEntry)
    && isTrack(activeEntry.track)
    && isTrack(value.currentTrack)
    && activeEntry.track.id === value.currentTrack.id
}

function createQueueEntry(track: Track, source: QueueEntry['source']): QueueEntry {
  const id = globalThis.crypto?.randomUUID?.()
    ?? `queue-${Date.now().toString(36)}-${(++queueEntrySequence).toString(36)}`
  return { id, track, source }
}

function shuffledQueue(queue: PlaybackQueue): PlaybackQueue {
  return shuffleUpcoming(queue)
}

function startAudioEntry(
  entry: QueueEntry,
  queue: PlaybackQueue,
  shouldPlay: boolean,
  set: (partial: Partial<PlayerState>) => void,
): void {
  const version = ++playbackVersion
  failedPlaybackVersion = -1
  if (shouldPlay) isRestoringPlayback = false
  audioElement.pause()
  audioElement.src = `/api/tracks/${entry.track.id}/stream`
  audioElement.load()
  set({
    queue: { ...queue, currentEntryId: entry.id },
    currentTrack: entry.track,
    isPlaying: false,
    position: 0,
    duration: entry.track.duration,
  })

  if (shouldPlay) {
    void audioElement.play().catch(() => handleAudioFailure(version))
  }
}

function handleAudioFailure(version: number): void {
  if (version !== playbackVersion || failedPlaybackVersion === version) return
  failedPlaybackVersion = version

  const state = usePlayerStore.getState()
  const failedTrack = state.currentTrack
  if (!failedTrack) return

  state.showToast(`Tidak dapat memutar "${failedTrack.title}". Beralih ke lagu berikutnya.`)

  const currentIndex = currentQueueIndex(state.queue)
  const candidateIndices = [
    ...state.queue.entries.map((_, index) => index).filter((index) => index > currentIndex),
    ...(state.repeat === 'all'
      ? state.queue.entries.map((_, index) => index).filter((index) => index <= currentIndex)
      : []),
  ]
  const nextEntry = candidateIndices
    .map((index) => state.queue.entries[index])
    .find((entry) => entry && entry.track.id !== failedTrack.id)

  if (nextEntry) {
    state.playQueueEntry(nextEntry.id, !isRestoringPlayback)
  } else {
    audioElement.pause()
    usePlayerStore.setState({ isPlaying: false })
  }
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => {
      function startEntry(
        entry: QueueEntry,
        queue: PlaybackQueue,
        shouldPlay: boolean,
        extra: Partial<PlayerState> = {},
      ) {
        startAudioEntry(entry, queue, shouldPlay, (partial) => set({ ...partial, ...extra }))
      }

      return {
        currentTrack: null,
        isPlaying: false,
        position: 0,
        duration: 0,
        volume: audioElement.volume,
        queue: { entries: [], currentEntryId: null, context: null },
        queueLoading: false,
        queueLoadVersion: 0,
        shuffle: false,
        repeat: 'off',
        toastMessage: null,

        startFromContext(track, tracks, context, contextLoading) {
          const currentState = get()
          const version = currentState.queueLoadVersion + 1
          const contextTracks = tracks.some((candidate) => candidate.id === track.id)
            ? tracks
            : [...tracks, track]
          const contextEntries = contextTracks.map((candidate) =>
            createQueueEntry(candidate, 'context'),
          )
          const selectedEntry = contextEntries.find((entry) => entry.track.id === track.id)
          if (!selectedEntry) {
            throw new Error('Lagu yang dipilih tidak ada dalam konteks pemutaran.')
          }

          const manualEntries = currentState.queue.entries.filter(
            (entry) => entry.source === 'manual',
          )
          let queue: PlaybackQueue = {
            entries: [...contextEntries, ...manualEntries],
            currentEntryId: selectedEntry.id,
            context,
          }
          if (currentState.shuffle) queue = shuffledQueue(queue)

          startEntry(selectedEntry, queue, true, {
            queueLoading: contextLoading,
            queueLoadVersion: version,
          })
          return version
        },

        completeContextLoad(version, tracks) {
          const state = get()
          if (version !== state.queueLoadVersion || !state.queueLoading) return

          const activeTrack = state.currentTrack
          const activeIndex = tracks.findIndex((track) => track.id === activeTrack?.id)
          if (activeIndex < 0 || !activeTrack) {
            set({ queueLoading: false })
            return
          }

          const contextEntries = tracks.map((track) => createQueueEntry(track, 'context'))
          const activeEntry = contextEntries[activeIndex]
          if (!activeEntry) {
            set({ queueLoading: false })
            return
          }

          const manualEntries = state.queue.entries.filter(
            (entry) => entry.source === 'manual',
          )
          let queue: PlaybackQueue = {
            entries: [...contextEntries, ...manualEntries],
            currentEntryId: activeEntry.id,
            context: state.queue.context,
          }
          if (state.shuffle) queue = shuffledQueue(queue)
          set({ queue, queueLoading: false })
        },

        failContextLoad(version, message) {
          if (version !== get().queueLoadVersion) return
          set({ queueLoading: false })
          get().showToast(
            `Antrean pustaka lengkap tidak dapat dimuat. Lagu yang tersedia tetap bisa diputar. ${message}`,
          )
        },

        playQueueEntry(entryId, shouldPlay = true) {
          const state = get()
          const entry = state.queue.entries.find((candidate) => candidate.id === entryId)
          if (!entry) return
          if (shouldPlay) isRestoringPlayback = false
          startEntry(entry, state.queue, shouldPlay)
        },

        addToQueue(track) {
          const state = get()
          const entry = createQueueEntry(track, 'manual')
          set({
            queue: { ...state.queue, entries: [...state.queue.entries, entry] },
          })
          get().showToast(`"${track.title}" ditambahkan ke antrean.`)
        },

        playNext(track) {
          const state = get()
          const entry = createQueueEntry(track, 'manual')
          const queue = insertNext(state.queue, entry)
          if (!state.currentTrack) {
            startEntry(entry, queue, true)
            return
          }
          set({ queue })
          get().showToast(`"${track.title}" akan diputar berikutnya.`)
        },

        removeQueuedEntry(entryId) {
          const state = get()
          const queue = removeUpcoming(state.queue, entryId)
          if (queue === state.queue) return
          set({ queue })
          get().showToast('Lagu dihapus dari antrean.')
        },

        moveQueuedEntry(entryId, targetEntryId) {
          const state = get()
          const queue = moveUpcoming(state.queue, entryId, targetEntryId)
          if (queue !== state.queue) set({ queue })
        },

        moveQueuedEntryBy(entryId, direction) {
          const state = get()
          const queue = moveUpcomingBy(state.queue, entryId, direction)
          if (queue !== state.queue) set({ queue })
        },

        clearQueue() {
          const state = get()
          const queue = clearUpcoming(state.queue)
          if (queue.entries.length === state.queue.entries.length) return
          set({ queue })
          get().showToast('Antrean berikutnya dikosongkan.')
        },

        nextTrack(autoAdvance = false, ignoreRepeatOne = false) {
          const state = get()
          const currentIndex = currentQueueIndex(state.queue)

          if (state.repeat === 'one' && !ignoreRepeatOne && currentIndex >= 0) {
            const currentEntry = state.queue.entries[currentIndex]
            if (currentEntry) startEntry(currentEntry, state.queue, autoAdvance || state.isPlaying)
            return
          }

          if (
            state.shuffle &&
            state.repeat === 'all' &&
            currentIndex === state.queue.entries.length - 1 &&
            state.queue.entries.length > 1
          ) {
            const currentEntry = state.queue.entries[currentIndex]
            if (!currentEntry) return
            const upcoming = shuffleUpcoming({
              ...state.queue,
              entries: state.queue.entries.filter((entry) => entry.id !== currentEntry.id),
              currentEntryId: null,
            }).entries
            const entries = [currentEntry, ...upcoming]
            const nextEntry = entries[1]
            if (nextEntry) {
              startEntry(
                nextEntry,
                { ...state.queue, entries, currentEntryId: nextEntry.id },
                autoAdvance || state.isPlaying,
              )
            }
            return
          }

          const nextIndex = nextQueueIndex(
            state.queue,
            state.repeat,
            ignoreRepeatOne,
          )
          if (nextIndex === null) {
            if (autoAdvance) {
              set({ isPlaying: false, position: audioElement.currentTime })
            }
            return
          }

          const nextEntry = state.queue.entries[nextIndex]
          if (nextEntry) {
            startEntry(nextEntry, state.queue, autoAdvance || state.isPlaying)
          }
        },

        previousTrack() {
          const state = get()
          if (!state.currentTrack) return

          if (state.position > 3) {
            if (audioElement.readyState > 0) audioElement.currentTime = 0
            set({ position: 0 })
            return
          }

          const previousIndex = previousQueueIndex(state.queue, state.repeat)
          const previousEntry = previousIndex === null
            ? undefined
            : state.queue.entries[previousIndex]
          if (!previousEntry) {
            if (audioElement.readyState > 0) audioElement.currentTime = 0
            set({ position: 0 })
            return
          }

          startEntry(previousEntry, state.queue, state.isPlaying)
        },

        toggleShuffle() {
          const state = get()
          const shuffle = !state.shuffle
          set({
            shuffle,
            queue: shuffle ? shuffledQueue(state.queue) : state.queue,
          })
        },

        cycleRepeat() {
          const repeat: RepeatMode = get().repeat === 'off'
            ? 'all'
            : get().repeat === 'all'
              ? 'one'
              : 'off'
          set({ repeat })
        },

        async togglePlayback() {
          const state = get()
          if (!state.currentTrack) {
            const firstEntry = state.queue.entries[0]
            if (firstEntry) startEntry(firstEntry, state.queue, true)
            return
          }

          if (audioElement.paused) {
            if (audioElement.ended || state.position >= state.duration) {
              audioElement.currentTime = 0
              set({ position: 0 })
            }
            const version = playbackVersion
            isRestoringPlayback = false
            try {
              await audioElement.play()
            } catch {
              handleAudioFailure(version)
            }
          } else {
            audioElement.pause()
          }
        },

        seek(position) {
          if (!Number.isFinite(position)) return
          const duration = get().duration
          const nextPosition = Math.min(Math.max(position, 0), duration)
          if (audioElement.readyState > 0) audioElement.currentTime = nextPosition
          set({ position: nextPosition })
        },

        setVolume(volume) {
          if (!Number.isFinite(volume)) return
          const nextVolume = Math.min(Math.max(volume, 0), 1)
          if (nextVolume > 0) lastAudibleVolume = nextVolume
          audioElement.volume = nextVolume
          set({ volume: nextVolume })
        },

        toggleMute() {
          const { volume, setVolume } = get()
          if (volume > 0) {
            lastAudibleVolume = volume
            setVolume(0)
          } else {
            setVolume(lastAudibleVolume || 0.75)
          }
        },

        showToast(message) {
          if (toastTimer) clearTimeout(toastTimer)
          set({ toastMessage: message })
          toastTimer = setTimeout(() => {
            set({ toastMessage: null })
            toastTimer = undefined
          }, 4500)
        },

        dismissToast() {
          if (toastTimer) clearTimeout(toastTimer)
          toastTimer = undefined
          set({ toastMessage: null })
        },

        restoreAudio() {
          const { currentTrack, position, volume } = get()
          audioElement.pause()
          audioElement.volume = volume
          lastAudibleVolume = volume > 0 ? volume : 0.75
          set({
            isPlaying: false,
            queueLoading: false,
            duration: currentTrack?.duration ?? 0,
          })
          if (!currentTrack) {
            isRestoringPlayback = false
            return
          }

          isRestoringPlayback = true
          playbackVersion += 1
          failedPlaybackVersion = -1
          audioElement.src = `/api/tracks/${currentTrack.id}/stream`
          audioElement.load()
          set({ position: Math.min(Math.max(position, 0), currentTrack.duration) })
        },
      }
    },
    {
      name: 'musikplayer-player',
      version: 1,
      partialize: (state): PersistedPlayerState => ({
        queue: state.queue,
        currentTrack: state.currentTrack,
        position: state.position,
        volume: state.volume,
        shuffle: state.shuffle,
        repeat: state.repeat,
      }),
      merge: (persistedState, currentState) => {
        if (persistedState === undefined) return currentState
        if (!isPersistedPlayerState(persistedState)) {
          console.error('Status pemutar tersimpan tidak valid. Menggunakan status awal.')
          return {
            ...currentState,
            isPlaying: false,
          }
        }
        return {
          ...currentState,
          ...persistedState,
          isPlaying: false,
          queueLoading: false,
          queueLoadVersion: 0,
          duration: persistedState.currentTrack?.duration ?? 0,
          toastMessage: null,
        }
      },
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.error('Pemulihan status pemutar dari penyimpanan lokal gagal.', error)
          return
        }
        state?.restoreAudio()
      },
    },
  ),
)

audioElement.addEventListener('play', () => {
  usePlayerStore.setState({ isPlaying: true })
})

audioElement.addEventListener('pause', () => {
  if (!audioElement.paused) return
  usePlayerStore.setState({
    isPlaying: false,
    position: audioElement.currentTime,
  })
})

audioElement.addEventListener('timeupdate', () => {
  const position = audioElement.currentTime
  const currentPosition = usePlayerStore.getState().position
  if (Math.floor(position) !== Math.floor(currentPosition)) {
    usePlayerStore.setState({ position })
  }
})

audioElement.addEventListener('loadedmetadata', () => {
  isRestoringPlayback = false
  const state = usePlayerStore.getState()
  const duration = Number.isFinite(audioElement.duration)
    ? audioElement.duration
    : state.duration
  const position = Math.min(state.position, duration)
  if (position > 0) audioElement.currentTime = position
  usePlayerStore.setState({ duration, position })
})

audioElement.addEventListener('ended', () => {
  usePlayerStore.getState().nextTrack(true)
})

audioElement.addEventListener('volumechange', () => {
  const volume = audioElement.volume
  if (volume > 0) lastAudibleVolume = volume
  usePlayerStore.setState({ volume })
})

audioElement.addEventListener('error', () => {
  handleAudioFailure(playbackVersion)
})

window.addEventListener('pagehide', () => {
  const state = usePlayerStore.getState()
  if (!state.currentTrack) return
  usePlayerStore.setState({
    position: Number.isFinite(audioElement.currentTime)
      ? audioElement.currentTime
      : state.position,
    volume: audioElement.volume,
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    const state = usePlayerStore.getState()
    if (!state.currentTrack) return
    usePlayerStore.setState({
      position: Number.isFinite(audioElement.currentTime)
        ? audioElement.currentTime
        : state.position,
      volume: audioElement.volume,
    })
  })
})
