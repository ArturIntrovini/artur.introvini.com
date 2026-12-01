function isDark() {
  return document.documentElement.classList.contains('dark') ||
    (!document.documentElement.classList.contains('light') &&
     window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function updateThemeButton() {
  var btn = document.getElementById('theme-toggle');
  if (!btn) return;
  var dark = isDark();
  btn.setAttribute('aria-label', i18n.t(dark ? 'Switch to light mode' : 'Switch to dark mode'));
  var sun = btn.querySelector('.icon-sun');
  var moon = btn.querySelector('.icon-moon');
  sun.classList.toggle('icon-current', !dark);
  sun.classList.toggle('icon-other', dark);
  moon.classList.toggle('icon-current', dark);
  moon.classList.toggle('icon-other', !dark);
}
function toggleTheme() {
  var dark = isDark();
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(dark ? 'light' : 'dark');
  localStorage.setItem('theme', dark ? 'light' : 'dark');
  updateThemeButton();
}
function toggleMenu() {
  var menu = document.getElementById('mobile-menu');
  var burger = document.getElementById('burger');
  var willOpen = menu.hidden;
  menu.hidden = !willOpen;
  burger.setAttribute('aria-expanded', String(willOpen));
  burger.setAttribute('aria-label', i18n.t(willOpen ? 'Close navigation menu' : 'Open navigation menu'));
}
document.getElementById('theme-toggle').addEventListener('click', function(e) {
  toggleTheme(); if (e.detail > 0) this.blur();
});
document.getElementById('burger').addEventListener('click', function(e) {
  toggleMenu(); if (e.detail > 0) this.blur();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function() {
  if (!localStorage.getItem('theme')) updateThemeButton();
});
updateThemeButton();
document.addEventListener('sitelangchange', function() {
  updateThemeButton();
  var burger = document.getElementById('burger');
  burger.setAttribute('aria-label', i18n.t(burger.getAttribute('aria-expanded') === 'true' ? 'Close navigation menu' : 'Open navigation menu'));
});
