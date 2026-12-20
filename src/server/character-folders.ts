import { readdir } from 'node:fs/promises';
import path from 'node:path';

// File IDs remain flat so existing links, history and pending loads still work.
export async function characterFolders(root: string) {
  try {
    return (await readdir(root, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name))
      .map(entry => path.join(root, entry.name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function locateCharacter(root: string, idName: string) {
  const parents = await characterFolders(root);
  const matches = (folder: string) => path.basename(folder) === idName;
  const parent = parents.find(matches);
  if (parent) return { parent, folder: parent };
  for (const parent of parents) {
    const folder = (await characterFolders(path.join(parent, 'variations'))).find(matches);
    if (folder) return { parent, folder };
  }
  return null;
}
