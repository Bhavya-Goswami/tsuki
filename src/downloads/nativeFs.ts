import { Directory, File, FileMode, Paths } from 'expo-file-system';
import type { AppendHandle, DownloadFs } from './engine';

export const DOWNLOAD_DIR = 'tsuki-downloads';

export function downloadRoot(): Directory {
  return new Directory(Paths.document, DOWNLOAD_DIR);
}

export function createNativeFs(): DownloadFs {
  const root = downloadRoot();
  const ensureRoot = () => {
    if (!root.exists) root.create({ intermediates: true, idempotent: true });
  };
  const pathIn = (name: string) => new File(root, name).uri;

  return {
    partPath: (id) => pathIn(`${id}.ts.part`),
    finalPath: (id) => pathIn(`${id}.ts`),
    subtitlePath: (id) => pathIn(`${id}.vtt`),

    async openAppend(path: string, truncate: boolean): Promise<AppendHandle> {
      ensureRoot();
      const file = new File(path);
      if (!file.exists) file.create({ intermediates: true });
      const handle = file.open(truncate ? FileMode.Truncate : FileMode.Append);
      return {
        write: (bytes) => handle.writeBytes(bytes),
        close: () => {
          try {
            handle.close();
          } catch {
            // already closed by a cancelled run
          }
        },
      };
    },

    async finalize(part: string, final: string) {
      const src = new File(part);
      const dest = new File(final);
      if (dest.exists) dest.delete();
      await src.move(dest);
    },

    async writeText(path: string, text: string) {
      ensureRoot();
      const file = new File(path);
      if (!file.exists) file.create({ intermediates: true });
      await file.write(text);
    },

    async remove(path: string) {
      const file = new File(path);
      if (file.exists) file.delete();
    },

    sizeOf(path: string) {
      const file = new File(path);
      return file.exists ? file.size : 0;
    },
  };
}

export function availableDiskSpace(): number {
  return Paths.availableDiskSpace;
}

export function totalDiskSpace(): number {
  return Paths.totalDiskSpace;
}