import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

const SPENT_INTERSTITIAL: InjectionKey<Ref<boolean>> = Symbol('spent-interstitial')

/** Whether there is nothing left for this view's interstitial to front: its
 *  clock is running, or its rules card is read or closed. The card dismisses
 *  itself the way it does in the booth, so the view's own `done` wiring still runs. */
export const provideSpentInterstitial = (spent: Ref<boolean>) => provide(SPENT_INTERSTITIAL, spent)

export const useSpentInterstitial = (): Ref<boolean> => inject(SPENT_INTERSTITIAL, ref(false))
