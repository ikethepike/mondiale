<template>
  <ModalCard
    eyebrow="Invite"
    title="Scan to join"
    close-label="Close invite code"
    @close="$emit('close')"
  >
    <div class="pane-content qr-body">
      <!-- The code is the point, so it gets the whole stage. Rendered as SVG
             rather than a canvas: it stays sharp at any size, prints, and the
             branded M can sit in the middle as real markup. -->
      <div class="qr-frame">
        <svg
          :viewBox="`0 0 ${moduleCount} ${moduleCount}`"
          class="qr-code"
          role="img"
          :aria-label="`QR code to join the game at ${url}`"
          shape-rendering="crispEdges"
        >
          <rect :width="moduleCount" :height="moduleCount" fill="var(--background-color)" />
          <path :d="modulePath" fill="var(--black)" />
        </svg>

        <!-- The M sits over the code's centre. Error correction level H
               tolerates ~30% occlusion, and the badge covers far less. -->
        <span class="qr-badge" aria-hidden="true">
          <svg viewBox="0 0 100 100" class="qr-badge-mark">
            <path :d="MONOGRAM_PATH" transform="translate(17.881 18.206) scale(1.65)" />
          </svg>
        </span>
      </div>

      <p class="qr-hint">
        Point a camera at the code, or join at
        <!-- The address looked tappable and did nothing. It is a button now:
               the one thing a person wants from a link they cannot scan is to
               take it with them. -->
        <button
          type="button"
          class="qr-url"
          :aria-label="`Copy invite link, ${prettyUrl}`"
          @click="copyUrl"
        >
          <strong>{{ prettyUrl }}</strong>
        </button>
      </p>
      <!-- Announced, not just tinted, so it lands for a screen reader too. -->
      <p class="qr-copied" role="status" aria-live="polite">
        <span v-if="hasCopied">Link copied</span>
      </p>
    </div>
  </ModalCard>
</template>

<script lang="ts" setup>
import qrcode from 'qrcode-generator'
import ModalCard from '~/components/modal/ModalCard.vue'
import { prettyInviteUrl, useInviteLink } from '~~/lib/use-invite-link'
import { MONOGRAM_PATH } from '~~/lib/wordmark'

const props = defineProps({
  url: { type: String, required: true },
})

defineEmits(['close'])

/** Level H (~30% recoverable) so the centre badge can never make the code
 *  unreadable; type 0 lets the encoder pick the smallest version that fits. */
const code = computed(() => {
  const qr = qrcode(0, 'H')
  qr.addData(props.url)
  qr.make()
  return qr
})

const moduleCount = computed(() => code.value.getModuleCount())

/** ONE path for every dark module — thousands of <rect> nodes is a lot of DOM
 *  for a picture that never changes. */
const modulePath = computed(() => {
  const qr = code.value
  const count = qr.getModuleCount()
  let path = ''
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (qr.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`
    }
  }
  return path
})

const prettyUrl = computed(() => prettyInviteUrl(props.url))

// Same helper the lobby's invite button uses, so a link copied here and a link
// shared there can never differ.
const { hasCopied, copy: copyUrl } = useInviteLink(() => props.url)
</script>

<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.qr-body {
  gap: 1.6rem;
  display: flex;
  align-items: center;
  padding-bottom: 2.4rem;
  flex-flow: column nowrap;
}

.qr-frame {
  width: 100%;
  display: grid;
  max-width: 28rem;
  place-items: center;
  aspect-ratio: 1;
  position: relative;
  // A quiet margin so a phone camera can find the code's edges against the
  // pane — a QR printed flush to its container reads slowly.
  padding: 1.2rem;
  border-radius: 0.8rem;
  background: var(--background-color);
  border: 0.1rem solid $hairline;
}

.qr-code {
  width: 100%;
  height: 100%;
  display: block;
}

.qr-badge {
  position: absolute;
  display: grid;
  place-items: center;
  width: 22%;
  aspect-ratio: 1;
  border-radius: 0.6rem;
  background: var(--background-color);
  // The quiet ring keeps the badge from touching live modules, which is what
  // makes a centre logo scan reliably rather than sometimes.
  box-shadow: 0 0 0 0.4rem var(--background-color);
}

.qr-badge-mark {
  width: 78%;
  height: 78%;
  display: block;
  fill: var(--dark-blue);
}

.qr-hint {
  margin: 0;
  text-align: center;
  font-size: 1.5rem;
  opacity: 0.75;
}

// Looks like the address it is, behaves like the button it now is.
.qr-url {
  border: none;
  padding: 0.4rem 0;
  cursor: pointer;
  color: inherit;
  font: inherit;
  background: none;
  text-decoration: underline dotted;
  text-underline-offset: 0.25em;

  &:hover,
  &:focus-visible {
    text-decoration-style: solid;
  }
}

// Reserves its line so the card does not jump when the message appears.
.qr-copied {
  margin: 0;
  min-height: 1.8rem;
  font-size: 1.3rem;
  text-align: center;
  color: var(--dark-blue);
  opacity: 0.8;
}
</style>
