import { useLibraryStore } from '../stores/libraryStore'
import type { Track } from '../types'
import { Icon } from './Icon'

export function TrackLikeButton({
  track,
  className = '',
}: {
  track: Track
  className?: string
}) {
  const likedOverride = useLibraryStore((state) => state.likedOverrides[track.id])
  const pending = useLibraryStore((state) => state.likePending[track.id] ?? false)
  const toggleLike = useLibraryStore((state) => state.toggleLike)
  const isLiked = likedOverride ?? track.is_liked ?? false

  return (
    <button
      className={`icon-button track-like-button${isLiked ? ' is-liked' : ''}${className ? ` ${className}` : ''}`}
      type="button"
      aria-label={isLiked
        ? `Hapus "${track.title}" dari lagu yang disukai`
        : `Sukai "${track.title}"`}
      aria-pressed={isLiked}
      disabled={pending}
      onClick={() => {
        void toggleLike(track)
      }}
    >
      <Icon name="heart" size={18} />
    </button>
  )
}
