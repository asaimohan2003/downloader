import { createStore, useStore } from '@/lib/store';

const scrolling = createStore(false);
let timer: ReturnType<typeof setTimeout> | undefined;

export const useIsScrolling = () => useStore(scrolling, (s) => s);

/** Spread onto any list/ScrollView: the floating mini-player hides while it scrolls and returns when it settles. */
export const hideChromeOnScroll = {
  scrollEventThrottle: 32,
  onScroll: () => {
    scrolling.set(true);
    clearTimeout(timer);
    timer = setTimeout(() => scrolling.set(false), 350);
  },
};
