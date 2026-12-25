/** Files that the studio hands over. */
import { getState, projectFile, say } from './store.js';

export const download = (blob: Blob, name: string) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
};
export const fileName = (title: string) =>
  title
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'record';

/** The whole project as a file. This is also the way out when the browser cannot store it. */
export async function saveProjectFile(): Promise<void> {
  try {
    const { blob, missing } = await projectFile();
    download(blob, `${fileName(getState().history.present.title)}.grooveframe.json`);
    if (missing)
      say(
        `${missing} ${missing === 1 ? 'image could not be read and is' : 'images could not be read and are'} not in the file.`,
        true,
      );
  } catch (error) {
    say(`The file could not be written. ${error instanceof Error ? error.message : ''}`.trim(), true);
  }
}
