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
  let isFailureLogged = false

  function logFirstFailure(message: string, error: unknown) {
    if (!isFailureLogged) console.error(message, error)
    isFailureLogged = true
  }

  function stopWatching() {
    watcher?.close()
    watcher = undefined
    watchedFolderId = undefined
  }

  function startWatching(folderId: number) {
    try {
      const startedWatcher = watchFolder(folder, onChange)
      startedWatcher.on('error', error => {
        logFirstFailure(`Watching ${folder} failed, so changes show on the reread until it is watched again:`, error)
        if (watcher === startedWatcher) stopWatching()
      })
      watcher = startedWatcher
      watchedFolderId = folderId
    } catch (error) {
      logFirstFailure(`Cannot watch ${folder}, so changes show on the reread until it is watched:`, error)
    }
  }

  async function keepWatching() {
    const folderId = await folderIdOf(folder)
    if (folderId === watchedFolderId) {
      // A watch that lasts until the next reread ends the failure streak; one that breaks at once stays in it, so a broken folder logs once.
      if (watcher) isFailureLogged = false
      return
    }

    stopWatching()
    if (folderId !== undefined) startWatching(folderId)
  }

  return { keepWatching }
}
