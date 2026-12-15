import { describe, expect, it } from 'vitest'
import {
  clearUpcoming,
  currentQueueIndex,
  insertNext,
  moveUpcoming,
  nextQueueIndex,
  previousQueueIndex,
  removeUpcoming,
  shuffleUpcoming,
} from './playerQueue'
import type { PlaybackQueue, QueueEntry } from './playerQueue'

const entries = [
  createEntry('past', 1),
  createEntry('current', 2),
  createEntry('third', 3),
  createEntry('fourth', 4),
]

const queue: PlaybackQueue = {
  entries,
  currentEntryId: 'current',
  context: { type: 'library' },
}

describe('player queue helpers', () => {
  it('shuffles only upcoming entries and keeps every entry once', () => {
    const shuffled = shuffleUpcoming(queue, () => 0)

    expect(shuffled.entries.slice(0, 2).map((entry) => entry.id)).toEqual([
      'past',
      'current',
    ])
    expect(shuffled.entries.slice(2).map((entry) => entry.id)).toEqual([
      'fourth',
      'third',
    ])
    expect(new Set(shuffled.entries.map((entry) => entry.id)).size).toBe(entries.length)
    expect(shuffled.entries[2]?.track.id).not.toBe(2)
  })

  it('inserts, reorders, and removes only upcoming entries', () => {
    const inserted = insertNext(queue, createEntry('manual', 5))
    expect(inserted.entries.map((entry) => entry.id)).toEqual([
      'past',
      'current',
      'manual',
      'third',
      'fourth',
    ])

    const reordered = moveUpcoming(inserted, 'fourth', 'manual')
    expect(reordered.entries.map((entry) => entry.id)).toEqual([
      'past',
      'current',
      'fourth',
      'manual',
      'third',
    ])
    expect(removeUpcoming(reordered, 'current')).toBe(reordered)
    expect(removeUpcoming(reordered, 'manual').entries.map((entry) => entry.id)).toEqual([
      'past',
      'current',
      'fourth',
      'third',
    ])
  })

  it('clears only future entries and keeps the active track', () => {
    const cleared = clearUpcoming(queue)
    expect(cleared.entries.map((entry) => entry.id)).toEqual(['past', 'current'])
    expect(cleared.currentEntryId).toBe('current')
    expect(currentQueueIndex(cleared)).toBe(1)
  })

  it('selects next and previous entries for each repeat mode', () => {
    expect(nextQueueIndex(queue, 'off')).toBe(2)
    expect(nextQueueIndex(queue, 'one')).toBe(1)
    expect(nextQueueIndex(queue, 'one', true)).toBe(2)
    expect(nextQueueIndex({ ...queue, entries: entries.slice(0, 2) }, 'off')).toBeNull()
    expect(nextQueueIndex({ ...queue, entries: entries.slice(0, 2) }, 'all')).toBe(0)
    expect(previousQueueIndex(queue, 'off')).toBe(0)
    expect(previousQueueIndex({ ...queue, currentEntryId: 'past' }, 'off')).toBeNull()
    expect(previousQueueIndex({ ...queue, currentEntryId: 'past' }, 'all')).toBe(3)
  })
})

function createEntry(id: string, trackId: number): QueueEntry {
  return {
    id,
    source: 'context',
    track: {
      id: trackId,
      title: id,
      artist: 'Unknown Artist',
      album: null,
      duration: 1,
      track_no: null,
      year: null,
      cover_url: null,
    },
  }
}
