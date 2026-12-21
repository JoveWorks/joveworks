<!--
  A quiet footer on the content slides: the deck's name and the slide number.
  Left off the cover, the closing slide and the full-frame live demo.
-->
<template>
  <footer
    v-if="!['cover', 'center', 'full'].includes($nav.currentLayout)"
    class="jw-footer"
  >
    <span>JoveWorks</span>
    <span>{{ $nav.currentPage }}</span>
  </footer>
</template>
