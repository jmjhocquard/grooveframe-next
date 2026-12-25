<script lang="ts">
import { presetConfig } from '@grooveframe/presets';

const pressings = { Black: '#141414', Red: '#b3261e', Bottle: '#0f4a3c' };
const scene = presetConfig('splatter', '/artwork');
let pressing = $state<keyof typeof pressings>('Red');
let ready = $state(false);
const config = $derived({ ...scene, records: [{ colors: [{ color: pressings[pressing] }] }] });

const watch = (element: Element) => {
  const done = () => {
    ready = true;
  };
  element.addEventListener('grooveframe:ready', done);
  return () => element.removeEventListener('grooveframe:ready', done);
};
</script>

<main>
  <h1>Signal Garden</h1>
  <groove-frame {config} alt={`Signal Garden on ${pressing.toLowerCase()} vinyl`} {@attach watch}></groove-frame>
  {#each Object.keys(pressings) as name}
    <label><input type="radio" bind:group={pressing} value={name} /> {name}</label>
  {/each}
  <p>{ready ? 'Drag to turn it.' : 'Loading'}</p>
</main>

<style>
  main { margin: auto; max-width: 40rem; }
  groove-frame { aspect-ratio: 1; display: block; }
</style>
