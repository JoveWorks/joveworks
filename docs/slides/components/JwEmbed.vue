<script setup lang="ts">
/**
 * The real editor in a slide, opened on an example. With `embed` it shows the
 * canvas alone, or with its NodeBook (`packages/editor/src/embed.ts`);
 * without, the whole editor.
 *
 * A built deck is published beside the editor (`/slidev/` on the public
 * site, `pnpm build:site`), so it embeds the editor it was deployed with.
 * `slidev dev` has no editor beside it and uses the public site, unless
 * `VITE_JOVEWORKS_URL` says otherwise, so a rehearsal can run against a local
 * build:
 *   VITE_JOVEWORKS_URL=http://localhost:5173 pnpm slides:dev
 *
 * The deck is light throughout, so the editor is asked for its light theme
 * whatever the presenting laptop prefers.
 *
 * Without a `height` the frame fills its slide, for a `layout: full` slide
 * that is the embed and nothing else.
 */
import { computed } from 'vue';

const props = defineProps<{
  example: string;
  embed?: 'canvas' | 'notebook';
  height?: number;
}>();

const site = (import.meta.env.VITE_JOVEWORKS_URL as string | undefined)
  ?? (import.meta.env.PROD ? window.location.origin : 'https://joveworks.thomasvanriel.com');
const src = computed(() => {
  const url = new URL(site);
  url.searchParams.set('example', props.example);
  if (props.embed !== undefined) url.searchParams.set('embed', props.embed);
  url.searchParams.set('theme', 'light');
  return url.href;
});
</script>

<template>
  <iframe :src="src" class="jw-embed" :style="{ height: height === undefined ? '100%' : `${height}px` }" title="JoveWorks" />
</template>

<style scoped>
.jw-embed {
  display: block;
  box-sizing: border-box;
  width: 100%;
  border: 1px solid #d9dde3;
  border-radius: 8px;
  background: #ffffff;
}
</style>
