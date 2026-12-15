import type { Track } from '../types'

export type QueueContext =
  | { type: 'library' }
  | { type: 'playlist'; playlistId: number; name: string }

export interface QueueEntry {
  id: string
  track: Track
  source: 'context' | 'manual'
}

export interface PlaybackQueue {
  entries: QueueEntry[]
  currentEntryId: string | null
  context: QueueContext | null
}

export type RepeatMode = 'off' | 'all' | 'one'

export function currentQueueIndex(queue: PlaybackQueue): number {
  return queue.entries.findIndex((entry) => entry.id === queue.currentEntryId)
}

export function shuffleUpcoming(
  queue: PlaybackQueue,
  random: () => number = Math.random,
): PlaybackQueue {
  const currentIndex = currentQueueIndex(queue)
  const boundary = currentIndex < 0 ? 0 : currentIndex + 1
  const entries = [...queue.entries]
  const upcoming = entries.slice(boundary)

  for (let index = upcoming.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[upcoming[index], upcoming[swapIndex]] = [upcoming[swapIndex], upcoming[index]]
  }

  entries.splice(boundary, upcoming.length, ...upcoming)
  const activeTrackId = currentIndex < 0 ? null : entries[currentIndex]?.track.id
  if (activeTrackId !== null && activeTrackId !== undefined && upcoming.length > 1) {
    const nextDifferentTrack = upcoming.findIndex((entry) => entry.track.id !== activeTrackId)
    if (nextDifferentTrack > 0 && upcoming[0]?.track.id === activeTrackId) {
      ;[upcoming[0], upcoming[nextDifferentTrack]] = [
        upcoming[nextDifferentTrack],
        upcoming[0],
      ]
      entries.splice(boundary, upcoming.length, ...upcoming)
    }
  }

  return { ...queue, entries }
}

export function insertNext(queue: PlaybackQueue, entry: QueueEntry): PlaybackQueue {
  const currentIndex = currentQueueIndex(queue)
  const insertionIndex = currentIndex < 0 ? 0 : currentIndex + 1
  const entries = [...queue.entries]
  entries.splice(insertionIndex, 0, entry)
  return { ...queue, entries }
}

export function removeUpcoming(
  queue: PlaybackQueue,
  entryId: string,
): PlaybackQueue {
  const currentIndex = currentQueueIndex(queue)
  const entryIndex = queue.entries.findIndex((entry) => entry.id === entryId)
  if (entryIndex <= currentIndex) return queue

  return {
    ...queue,
    entries: queue.entries.filter((entry) => entry.id !== entryId),
  }
}

export function moveUpcoming(
  queue: PlaybackQueue,
  entryId: string,
  targetEntryId: string,
): PlaybackQueue {
  const currentIndex = currentQueueIndex(queue)
  const fromIndex = queue.entries.findIndex((entry) => entry.id === entryId)
  const targetIndex = queue.entries.findIndex((entry) => entry.id === targetEntryId)
  if (
    fromIndex <= currentIndex ||
    targetIndex <= currentIndex ||
    fromIndex === targetIndex
  ) {
    return queue
  }

  const entries = [...queue.entries]
  const [entry] = entries.splice(fromIndex, 1)
  const adjustedTargetIndex = entries.findIndex((candidate) => candidate.id === targetEntryId)
  entries.splice(adjustedTargetIndex, 0, entry)
  return { ...queue, entries }
}

export function moveUpcomingBy(
  queue: PlaybackQueue,
  entryId: string,
  direction: -1 | 1,
): PlaybackQueue {
  const index = queue.entries.findIndex((entry) => entry.id === entryId)
  const targetIndex = index + direction
  if (targetIndex <= currentQueueIndex(queue) || targetIndex >= queue.entries.length) {
    return queue
  }
  const target = queue.entries[targetIndex]
  return target ? moveUpcoming(queue, entryId, target.id) : queue
}

export function clearUpcoming(queue: PlaybackQueue): PlaybackQueue {
  const currentIndex = currentQueueIndex(queue)
  return {
    ...queue,
    entries: currentIndex < 0 ? [] : queue.entries.slice(0, currentIndex + 1),
  }
}

export function nextQueueIndex(
  queue: PlaybackQueue,
  repeat: RepeatMode,
  ignoreRepeatOne = false,
): number | null {
  if (queue.entries.length === 0) return null
  const currentIndex = currentQueueIndex(queue)
  if (currentIndex < 0) return 0
  if (repeat === 'one' && !ignoreRepeatOne) return currentIndex
  if (currentIndex + 1 < queue.entries.length) return currentIndex + 1
  return repeat === 'all' ? 0 : null
}

export function previousQueueIndex(
  queue: PlaybackQueue,
  repeat: RepeatMode,
): number | null {
  const currentIndex = currentQueueIndex(queue)
  if (currentIndex < 0) return null
  if (currentIndex > 0) return currentIndex - 1
  return repeat === 'all' && queue.entries.length > 1
    ? queue.entries.length - 1
    : null
}
