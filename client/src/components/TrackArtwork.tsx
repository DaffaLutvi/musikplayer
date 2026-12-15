import { useState } from 'react'

interface TrackArtworkProps {
  trackId: number
  coverUrl: string | null
  size?: 'small' | 'large'
}

export function TrackArtwork({ trackId, coverUrl, size = 'small' }: TrackArtworkProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const dimension = size === 'large' ? 280 : 48
  const showCover = coverUrl !== null && failedUrl !== coverUrl

  return (
    <div
      className={`track-artwork artwork-${size} artwork-tone-${trackId % 3}`}
      aria-hidden="true"
    >
      {showCover && (
        <img
          src={coverUrl}
          alt=""
          width={dimension}
          height={dimension}
          loading={size === 'small' ? 'lazy' : 'eager'}
          decoding="async"
          onError={() => setFailedUrl(coverUrl)}
        />
      )}
    </div>
  )
}
