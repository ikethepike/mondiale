<template>
  <ModalCard eyebrow="Invited" title="Join a game" @close="$emit('close')">
    <form class="pane-content join-form" action="/join" @submit.prevent="join">
      <label for="join-invite">Paste the invite link, or type the room's three words.</label>
      <div class="join-field">
        <input
          id="join-invite"
          ref="input"
          v-model="invite"
          name="text"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          :aria-invalid="missed"
          aria-describedby="join-miss"
          @input="missed = false"
        />
        <ButtonFilled><span>Join</span></ButtonFilled>
      </div>
      <p id="join-miss" class="miss" role="status" aria-live="polite">
        <template v-if="missed">That names no room. It looks like beat-nose-month.</template>
      </p>
    </form>
  </ModalCard>
</template>
<script lang="ts" setup>
import ButtonFilled from '~/components/button/ButtonFilled.vue'
import ModalCard from '~/components/modal/ModalCard.vue'
import { roomPathFromInvite } from '~~/lib/room-name'

defineEmits(['close'])

const router = useRouter()
const input = ref<HTMLInputElement>()
const invite = ref('')
const missed = ref(false)

const join = () => {
  const room = roomPathFromInvite(invite.value)
  if (room) return void router.push(room)
  missed.value = true
  input.value?.focus()
}

onMounted(() => input.value?.focus())
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.join-form {
  display: flex;
  flex-flow: column nowrap;
  gap: 1.2rem;
}

.join-field {
  display: flex;

  input {
    flex: 1;
    min-width: 0;
    height: 5rem;
    padding: 0 1rem;
    font-family: inherit;
    border: 0.1rem solid var(--black);
    border-right: none;
    border-bottom-width: 0.2rem;
    border-radius: 0;
    border-top-left-radius: 0.6rem;
    background: glass(0.7);
  }

  :deep(.button) {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }
}

.miss {
  margin: 0;
  min-height: 2rem;
  font-size: 1.3rem;
  color: flame(1, 42%);
}
</style>
