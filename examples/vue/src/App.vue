<script setup lang="ts">
import { presetConfig } from '@grooveframe/presets';
import { computed, ref } from 'vue';

const pressings = { Black: '#141414', Red: '#b3261e', Bottle: '#0f4a3c' };
const pressing = ref<keyof typeof pressings>('Red');
const ready = ref(false);
const scene = presetConfig('splatter', '/artwork');
const config = computed(() => ({ ...scene, records: [{ colors: [{ color: pressings[pressing.value] }] }] }));
</script>

<template>
  <main>
    <h1>Signal Garden</h1>
    <!-- .prop hands over the object itself; an attribute would turn it into text. -->
    <groove-frame
      :config.prop="config"
      :alt="`Signal Garden on ${pressing.toLowerCase()} vinyl`"
      @grooveframe:ready="ready = true"
    />
    <label v-for="(_, name) in pressings" :key="name">
      <input v-model="pressing" type="radio" :value="name" /> {{ name }}
    </label>
    <p>{{ ready ? 'Drag to turn it.' : 'Loading' }}</p>
  </main>
</template>

<style>
main { margin: auto; max-width: 40rem; }
groove-frame { aspect-ratio: 1; display: block; }
</style>
