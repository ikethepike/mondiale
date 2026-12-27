<template>
  <main>
    <article class="intro pane tr tl decorator-bottom">
      <form action="/new" @submit.prevent="onSubmit">
        <header class="pane-content">
          <a class="logo" />
          <p>A world of facts and figures.</p>
        </header>

        <VariantPicker />

        <nav class="pane-content">
          <ButtonLine
            v-if="heldRoom"
            element="NuxtLink"
            :to="`/room/${encodeURIComponent(heldRoom)}`"
            class="wide"
          >
            <span
              >Back to <strong>{{ heldRoom }}</strong></span
            >
          </ButtonLine>
          <ButtonFilled class="start-button" :disabled="!online">
            <div class="button-content">
              <span>Create Game</span>
              <img src="~/assets/icons/arrow-right.svg" />
            </div>
          </ButtonFilled>
          <p v-if="!online" class="side-doors" role="status">
            You're offline. <NuxtLink to="/atlas">Explore the atlas</NuxtLink>
          </p>
          <p v-else class="side-doors">
            <a href="/?join" @click.prevent="joining = true">Join a game</a>
            <button v-if="installRoute" type="button" @click="onInstall">Install the app</button>
          </p>
        </nav>
      </form>
    </article>

    <footer class="site-footer">
      <NuxtLink to="/sources">Sources</NuxtLink>
      <span class="divider" aria-hidden="true">·</span>
      <NuxtLink to="/privacy">Privacy</NuxtLink>
      <span class="divider" aria-hidden="true">·</span>
      <span class="copyright">© {{ currentYear }} Mondiale</span>
      <NuxtLink
        class="version-flag"
        to="/version"
        external
        :title="`Version ${commitHash}`"
        aria-label="Version"
      >
        <!-- eslint-disable-next-line vue/no-v-html -- SVG forged locally from the commit hash -->
        <span class="flag" v-html="deployFlag.svg" />
      </NuxtLink>
    </footer>

    <JoinRoomModal v-if="joining" @close="joining = false" />
    <InstallStepsModal v-if="showInstallSteps" @close="showInstallSteps = false" />
  </main>
</template>
<script lang="ts" setup>
import InstallStepsModal from '~/components/modal/InstallStepsModal.vue'
import JoinRoomModal from '~/components/modal/JoinRoomModal.vue'
import { forgeFlag } from '~~/lib/flags/forge'
import { lastRoom } from '~~/lib/last-room'
import { newRoomPath } from '~~/lib/room-name'
import { useInstall } from '~~/lib/use-install'
import { useOnline } from '~~/lib/use-online'
import { usePageMeta } from '~~/lib/use-page-meta'

const router = useRouter()
const currentYear = new Date().getFullYear()
const { commitHash } = useRuntimeConfig().public
const deployFlag = forgeFlag(commitHash)

definePageMeta({
  pageTransition: {
    name: 'start',
  },
})

usePageMeta({ path: '/' })

const online = useOnline()
const joining = ref(false)
const showInstallSteps = ref(false)
const heldRoom = ref<string>()
const { route: installRoute, install } = useInstall()

const onInstall = () => {
  if (installRoute.value === 'steps') showInstallSteps.value = true
  else void install()
}

// Read after hydration: the page is prerendered, and none of this is known then.
onMounted(() => {
  heldRoom.value = lastRoom()
  joining.value = 'join' in router.currentRoute.value.query
})

const onSubmit = (event: Event) => {
  const fields = [...new FormData(event.target as HTMLFormElement).entries()].map(
    ([key, value]) => [key, value.toString()] as [string, string]
  )
  router.push(newRoomPath(fields))
}
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;

main {
  --footer-height: calc(4.8rem + var(--safe-bottom));

  width: 100%;
  display: flex;
  flex-flow: column nowrap;
  min-height: var(--viewport-height);
  position: relative;
  background: transparent;
}
.start-leave-active {
  transition: all 1s;
}
.start-leave-to {
  opacity: 0;
  transform: translateY(-100vh);
}

header {
  text-align: center;
}
.intro {
  width: 40rem;
  max-width: 100%;
  margin: auto;
}

// Phones: the card stretches toward the viewport and its sections spread
// out — logo up top, regions in the middle, the start button anchoring the
// bottom — instead of huddling at content height.
@media screen and (max-width: $tablet) {
  .intro {
    display: flex;
    min-height: calc(var(--viewport-height) - 3rem - var(--footer-height));

    form {
      flex: 1;
      display: flex;
      flex-flow: column nowrap;
      justify-content: space-between;
    }
  }
}
.logo {
  width: 100%;
  height: 4rem;
  display: block;
  background: black;
  margin-bottom: 1rem;
  mask: url(~/assets/logos/mondiale.svg) no-repeat center/contain;
}

nav {
  gap: 1.4rem;
  display: flex;
  flex-flow: column nowrap;
}
.wide {
  width: 100%;
}
.side-doors {
  gap: 2.4rem;
  margin: 0;
  display: flex;
  justify-content: center;
  font-size: 1.4rem;

  a,
  button {
    padding: 0.6rem 0;
    border: none;
    font: inherit;
    cursor: pointer;
    background: none;
    color: var(--text-color);
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
}
.start-button {
  width: 100%;
}
.start-button .button-content {
  width: 100%;
  display: flex;
  justify-content: space-between;
}
.start-button img {
  filter: invert(1);
}

.site-footer {
  height: var(--footer-height);
  gap: 1.6rem;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  padding-bottom: var(--safe-bottom);
  font-size: 1.3rem;
  position: relative;

  a {
    color: var(--text-color);
    opacity: 0.65;
    text-decoration: underline;
    text-underline-offset: 0.3em;
    transition: opacity var(--motion-quick);

    &:hover {
      opacity: 1;
    }
  }

  .copyright {
    opacity: 0.65;
  }

  .divider {
    opacity: 0.4;
  }

  .version-flag {
    position: absolute;
    top: 0;
    right: 1.6rem;
    bottom: var(--safe-bottom);
    display: flex;
    align-items: center;
    opacity: 0.65;

    &:hover {
      opacity: 1;
    }

    .flag {
      display: block;
      height: 1.2rem;
      border: 0.1rem solid var(--text-color);
    }

    :deep(svg) {
      display: block;
      height: 100%;
      width: auto;
    }
  }
}
</style>
