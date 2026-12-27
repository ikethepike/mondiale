<template>
  <ModalWrapper class="card-overlay" @click.self="$emit('close')">
    <article
      ref="card"
      tabindex="-1"
      class="pane tl decorator-bottom modal-card"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      @keydown.esc="$emit('close')"
    >
      <header class="pane-content modal-header">
        <div>
          <span class="eyebrow config-label">{{ eyebrow }}</span>
          <h2>{{ title }}</h2>
        </div>
        <button
          type="button"
          class="modal-close"
          :aria-label="closeLabel"
          title="Close"
          @click="$emit('close')"
        ></button>
      </header>

      <slot />
    </article>
  </ModalWrapper>
</template>
<script lang="ts" setup>
import ModalWrapper from '~/components/modal/ModalWrapper.vue'

defineProps({
  eyebrow: { type: String, required: true },
  title: { type: String, required: true },
  closeLabel: { type: String, default: 'Close' },
})

defineEmits(['close'])

const card = ref<HTMLElement>()
onMounted(() => {
  if (!card.value?.contains(document.activeElement)) card.value?.focus()
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.modal-wrapper.card-overlay {
  inset: 0;
  z-index: 4;
  position: fixed;
  display: flex;
  align-items: center;
  background: ink(0.35);
  backdrop-filter: blur(0.3rem);
  padding: calc(var(--safe-top) + 1.6rem) calc(var(--safe-right) + 1.2rem)
    calc(var(--safe-bottom) + 1.6rem) calc(var(--safe-left) + 1.2rem);
}

.modal-card {
  outline: none;
  width: 100%;
  margin: auto;
  max-width: 40rem;
  max-height: 100%;
  overflow-y: auto;
}

.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.2rem;
  padding-top: 2rem;
  padding-bottom: 1.2rem;
  border-bottom: 0.1rem solid $hairline;

  h2 {
    margin: 0.2rem 0 0;
    font-size: 2.4rem;
    color: var(--dark-blue);
  }
}

// Same masked-cross language as every other dismiss in the lobby.
.modal-close {
  width: 4.4rem;
  height: 4.4rem;
  padding: 0;
  border: none;
  flex-shrink: 0;
  cursor: pointer;
  background: none;
  opacity: 0.45;
  transition: opacity var(--motion-quick, 0.15s) ease;

  &::before {
    content: '';
    display: block;
    width: 100%;
    height: 100%;
    background: var(--black);
    mask: url('~/assets/icons/cross.svg') no-repeat center / 1.4rem;
  }

  &:hover,
  &:focus-visible {
    opacity: 1;
  }
}
</style>
