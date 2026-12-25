/** Releases from a headless CMS. Only `toRecord` knows the shape of its content; change it to fit yours. */
import { type GrooveframeInput, mount } from '@grooveframe/viewer';

interface Release {
  title: string;
  artist: string;
  cover: { url: string };
  backCover?: { url: string };
  label?: { url: string };
  pressing?: { colors: string[]; pattern?: 'solid' | 'splatter' | 'marble' };
  sealed?: boolean;
}

export function toRecord({ cover, backCover, label, pressing, sealed }: Release): GrooveframeInput {
  return {
    artwork: {
      front: { src: cover.url },
      ...(backCover && { back: { src: backCover.url } }),
      ...(label && { labelA: { src: label.url } }),
    },
    ...(pressing && {
      records: [
        { pattern: pressing.pattern ?? 'solid', colors: pressing.colors.map((color) => ({ color })) },
      ],
    }),
    film: { enabled: sealed ?? false },
    camera: { preset: sealed ? 'three-quarter' : 'record-out' },
  };
}

// Any API that answers with JSON: Sanity, Contentful, Strapi, Directus and Payload all do.
const answer = await fetch('/releases.json');
if (!answer.ok) throw new Error(`The releases could not be read: ${answer.status}`);
const releases = (await answer.json()) as Release[];
const shelf = document.querySelector('#shelf') as HTMLUListElement;
for (const release of releases) {
  const item = document.createElement('li');
  const text = `${release.artist}: ${release.title}`;
  mount(item, toRecord(release), { alt: text, poster: release.cover.url });
  const name = document.createElement('h2');
  name.textContent = text;
  item.append(name);
  shelf.append(item);
}
