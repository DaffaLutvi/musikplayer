import { useEffect, useRef, useState } from 'react'
import type { FormEvent, MouseEvent } from 'react'
import { useLibraryStore } from '../stores/libraryStore'
import type { Playlist } from '../types'
import { Icon } from './Icon'

export type PlaylistDialogMode = 'create' | 'edit' | 'delete'

interface PlaylistDialogProps {
  mode: PlaylistDialogMode | null
  playlist?: Playlist
  onClose: () => void
  onComplete?: () => void
}

export function PlaylistDialog({
  mode,
  playlist,
  onClose,
  onComplete,
}: PlaylistDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const createPlaylist = useLibraryStore((state) => state.createPlaylist)
  const updatePlaylist = useLibraryStore((state) => state.updatePlaylist)
  const deletePlaylist = useLibraryStore((state) => state.deletePlaylist)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (mode && !dialog.open) dialog.showModal()
    else if (!mode && dialog.open) dialog.close()
  }, [mode])

  useEffect(() => {
    setName(playlist?.name ?? '')
    setDescription(playlist?.description ?? '')
    setError(null)
    setBusy(false)
  }, [mode, playlist])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!mode || busy) return
    if (mode !== 'delete' && name.trim().length === 0) {
      setError('Masukkan nama playlist.')
      return
    }
    if (mode !== 'delete' && name.trim().length > 100) {
      setError('Nama playlist maksimal 100 karakter.')
      return
    }
    if (description.length > 500) {
      setError('Deskripsi playlist maksimal 500 karakter.')
      return
    }
    if (mode !== 'create' && !playlist) return

    setBusy(true)
    setError(null)
    try {
      if (mode === 'create') {
        await createPlaylist(name, description)
      } else if (mode === 'edit' && playlist) {
        await updatePlaylist(playlist.id, name, description)
      } else if (mode === 'delete' && playlist) {
        await deletePlaylist(playlist.id)
      }
      if (mode === 'delete') onComplete?.()
      onClose()
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Perubahan playlist tidak dapat disimpan.')
    } finally {
      setBusy(false)
    }
  }

  if (!mode) return null

  const isDelete = mode === 'delete'
  const title = mode === 'create'
    ? 'Buat playlist'
    : mode === 'edit'
      ? 'Ubah playlist'
      : 'Hapus playlist'

  return (
    <dialog
      className="app-dialog"
      ref={dialogRef}
      aria-labelledby="playlist-dialog-title"
      aria-describedby={isDelete ? 'playlist-delete-description' : undefined}
      onClose={onClose}
      onClick={(event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <form className="dialog-content" onSubmit={(event) => void handleSubmit(event)}>
        <header className="dialog-header">
          <div>
            <p className="eyebrow">KOLEKSI MUSIK</p>
            <h2 id="playlist-dialog-title">{title}</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Tutup dialog"
            title="Tutup dialog"
            autoFocus
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>

        {isDelete ? (
          <p className="dialog-copy" id="playlist-delete-description">
            Hapus playlist "{playlist?.name}"? Lagu di pustaka dan lagu yang disukai tidak akan dihapus.
          </p>
        ) : (
          <div className="dialog-fields">
            <label htmlFor="playlist-name">Nama playlist</label>
            <input
              id="playlist-name"
              name="name"
              type="text"
              maxLength={100}
              autoComplete="off"
              required
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <label htmlFor="playlist-description">Deskripsi</label>
            <textarea
              id="playlist-description"
              name="description"
              maxLength={500}
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.currentTarget.value)}
            />
          </div>
        )}

        {error && <p className="dialog-error" role="alert">{error}</p>}
        <footer className="dialog-actions">
          <button className="text-button" type="button" onClick={onClose}>
            Batal
          </button>
          <button
            className={isDelete ? 'danger-button' : 'primary-button'}
            type="submit"
            disabled={busy}
          >
            {busy ? 'Menyimpan...' : isDelete ? 'Hapus playlist' : 'Simpan'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
