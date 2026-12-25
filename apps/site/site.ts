/** Where this release lives. The only place that has to change when it moves. */
export const SITE = {
  version: '1.0.0',
  url: 'https://jmjhocquard.github.io/grooveframe-next/',
  repository: 'https://github.com/jmjhocquard/grooveframe-next',
  /** Whether the packages can be installed by name. Until then the guide points at the files of the release. */
  npm: true,
} as const;

export interface Page {
  readonly file: string;
  readonly title: string;
  readonly about: string;
}
/** The guide, in reading order. Every page is `content/<file>.md`. */
export const GUIDE: readonly { readonly title: string; readonly pages: readonly Page[] }[] = [
  {
    title: 'Start',
    pages: [
      { file: 'start', title: 'First record', about: 'Two tags, and a record stands on your page' },
      {
        file: 'artwork',
        title: 'Artwork',
        about: 'Sizes, bleed, formats and cropping of every printed face',
      },
      {
        file: 'scene',
        title: 'Vinyl, sleeve, light',
        about: 'What a scene is made of, with examples to copy',
      },
      { file: 'movement', title: 'Movement', about: 'Ready-made animations and a timeline of your own' },
      {
        file: 'export',
        title: 'Pictures and films',
        about: 'PNG, JPEG, WebP, MP4, WebM and numbered pictures',
      },
    ],
  },
  {
    title: 'Put it in a site',
    pages: [
      { file: 'frameworks', title: 'React, Vue, Svelte, Astro', about: 'The component and the element' },
      {
        file: 'cms',
        title: 'WordPress, Shopify, headless',
        about: 'Plugin, theme section and content from an API',
      },
      { file: 'iframe', title: 'Iframe', about: 'For site builders that take no scripts' },
      {
        file: 'hosting',
        title: 'Hosting and security',
        about: 'Files, other origins, content security policy',
      },
    ],
  },
  {
    title: 'Look it up',
    pages: [
      { file: 'element', title: 'The element', about: 'Attributes, properties, methods, events and styles' },
      { file: 'configuration', title: 'Configuration', about: 'Every setting with its range and default' },
      { file: 'javascript', title: 'JavaScript', about: 'What each package exports' },
    ],
  },
  {
    title: 'Behind it',
    pages: [
      { file: 'access', title: 'Accessibility', about: 'Keyboard, screen readers, reduced motion' },
      { file: 'speed', title: 'Browsers and speed', about: 'What runs where, and what it costs' },
      { file: 'drawing', title: 'How it is drawn', about: 'Physical sizes, light, grooves, film' },
      { file: 'releases', title: 'Releases and licences', about: 'Changes, stability, third parties' },
    ],
  },
];
