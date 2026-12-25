import * as film from '@grooveframe/export';
import * as viewer from '@grooveframe/viewer/auto';

/** What a test does with a page: everything goes through the public API. */
Object.assign(globalThis, { viewer, film });
document.documentElement.dataset['loaded'] = 'true';
