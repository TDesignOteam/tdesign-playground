import { applyTheme, loadThemePreference } from '@playground/common/theme';

const ENTER_CLASS = 't-popup--animation-expand-enter-active';
const LEAVE_CLASS = 't-popup--animation-expand-leave-active';

const storagePrefix = document.documentElement.dataset.storagePrefix!;
applyTheme(loadThemePreference(storagePrefix));
window.addEventListener('storage', (event) => {
  if (event.key === storagePrefix + '-theme' || event.key === null) {
    applyTheme(loadThemePreference(storagePrefix));
  }
});

function initializeNavigation() {
  const navigation = document.querySelector<HTMLDetailsElement>('.guide-nav')!;
  const summary = navigation.querySelector<HTMLElement>('summary')!;
  const header = document.querySelector<HTMLElement>('.guide-header')!;
  const links = navigation.querySelector<HTMLElement>('.guide-nav__links')!;
  const mobile = matchMedia('(width < 768px)');
  const observer = new ResizeObserver(updateLayout);

  let expanded = navigation.open;
  let transition = 0;

  function updateLayout() {
    const offset = (mobile.matches ? summary.offsetHeight : header.offsetHeight) + 24;
    document.documentElement.style.setProperty('--guide-scroll-offset', offset + 'px');
  }

  function updateMode() {
    transition++;
    expanded = !mobile.matches;
    links.classList.remove(ENTER_CLASS, LEAVE_CLASS);
    links.inert = !expanded;
    navigation.open = expanded;
    navigation.classList.toggle('guide-nav--expanded', expanded);
    updateLayout();
  }

  async function setExpanded(value: boolean) {
    if (expanded === value) return;

    expanded = value;
    const current = ++transition;
    navigation.open = true;
    navigation.classList.toggle('guide-nav--expanded', expanded);
    links.inert = !expanded;
    links.classList.remove(ENTER_CLASS, LEAVE_CLASS);
    links.classList.add(expanded ? ENTER_CLASS : LEAVE_CLASS);

    await Promise.allSettled(links.getAnimations().map(animation => animation.finished));
    if (current !== transition) return;

    navigation.open = expanded;
    links.classList.remove(ENTER_CLASS, LEAVE_CLASS);
  }

  summary.addEventListener('click', (event) => {
    if (!mobile.matches) return;

    event.preventDefault();
    setExpanded(!expanded);
  });

  navigation.addEventListener('click', (event) => {
    if (mobile.matches && event.target instanceof Element && event.target.closest('a')) {
      setExpanded(false);
    }
  });

  document.addEventListener('click', (event) => {
    if (mobile.matches && event.target instanceof Node && !navigation.contains(event.target)) {
      setExpanded(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !mobile.matches || !expanded) return;

    setExpanded(false);
    summary.focus();
  });

  observer.observe(header);
  observer.observe(summary);
  mobile.addEventListener('change', updateMode);
  updateMode();

  const target = document.getElementById(location.hash.slice(1));
  if (!target) return;

  if (target === document.querySelector('.guide-content > h2')) {
    window.scrollTo(0, 0);
  } else {
    target.scrollIntoView();
  }
}

window.addEventListener('load', initializeNavigation);
