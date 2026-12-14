import { watch } from 'node:fs'
import { stat } from 'node:fs/promises'

type FolderWatcher = { close(): void; on(event: 'error', listener: (error: Error) => void): unknown }

type ProgressWatchOptions = {
  folder: string
  onChange: () => void
  watchFolder?: (folder: string, onChange: () => void) => FolderWatcher
}

// The inode tells a folder removed and made again apart from the one being watched, which a watch can no longer see.
async function folderIdOf(folder: string): Promise<number | undefined> {
  return stat(folder).then(
    folderStats => (folderStats.isDirectory() ? folderStats.ino : undefined),
    () => undefined,
  )
}

/** keepWatching is called on every reread, so a folder made, removed or made again after the board started is watched within one reread. */
export function createProgressWatch({ folder, onChange, watchFolder = watch }: ProgressWatchOptions) {
  let watcher: FolderWatcher | undefined
  let watchedFolderId: number | undefined

  function stopWatching() {
    watcher?.close()
    watcher = undefined
    watchedFolderId = undefined
  }

  function startWatching(folderId: number) {
    watchedFolderId = folderId

    try {
      const startedWatcher = watchFolder(folder, onChange)
      startedWatcher.on('error', error => {
        console.error(`Watching ${folder} failed, so changes show on the reread until it is watched again:`, error)
        if (watcher === startedWatcher) stopWatching()
      })
      watcher = startedWatcher
    } catch (error) {
      console.error(`Cannot watch ${folder}, so changes show on the reread:`, error)
    }
  }

  async function keepWatching() {
    const folderId = await folderIdOf(folder)
    if (folderId === watchedFolderId) return

    stopWatching()
    if (folderId !== undefined) startWatching(folderId)
  }

  return { keepWatching }
}
