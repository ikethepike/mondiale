<template>
  <StaticPage>
    <h1>Privacy</h1>
    <p class="lead">Mondiale doesn't track you.</p>

    <ul class="policy">
      <li>No accounts, no analytics, no ads, no tracking cookies.</li>
      <li>No personal data is collected, profiled or shared with anyone.</li>
      <li>
        Games live under their random room name. The nickname and answers you enter exist only to
        run that game and are deleted automatically within two days.
      </li>
    </ul>

    <p class="lead">That's the entire policy.</p>
  </StaticPage>
</template>
<script lang="ts" setup>
import { usePageMeta } from '~~/lib/use-page-meta'

usePageMeta({
  path: '/privacy',
  title: 'Privacy',
  description:
    "Mondiale doesn't track you. No accounts, no analytics, no ads, no tracking cookies.",
})
</script>
<style lang="scss" scoped>
.lead {
  margin-bottom: 2rem;
}

.policy {
  margin: 0 0 2rem;
  padding-left: 1.8rem;

  li {
    margin-bottom: 1rem;
  }
}
</style>
