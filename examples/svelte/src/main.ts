// Before the first component, so that Svelte finds the element's "config" property and sets it instead of an attribute.
import '@grooveframe/viewer/auto';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') as HTMLElement });
