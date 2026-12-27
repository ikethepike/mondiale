<template>
  <ModalCard eyebrow="Install" title="Keep Mondiale close" @close="$emit('close')">
    <div class="pane-content">
      <p>Three taps put it on your Home Screen, full screen and ready offline.</p>
      <ol>
        <li>
          Tap <strong>Share</strong>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 15V3m0 0L8 7m4-4 4 4M8 10H5v11h14V10h-3" />
          </svg>
        </li>
        <li>Choose <strong>Add to Home Screen</strong></li>
        <li>Tap <strong>Add</strong></li>
      </ol>
    </div>
  </ModalCard>
</template>
<script lang="ts" setup>
import ModalCard from '~/components/modal/ModalCard.vue'

defineEmits(['close'])
</script>
<style lang="scss" scoped>
p {
  margin: 0 0 1.6rem;
}

ol {
  margin: 0;
  padding-left: 2.2rem;
}

li {
  padding: 0.8rem 0;
}

svg {
  width: 2rem;
  height: 2rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  vertical-align: text-bottom;
}
</style>
