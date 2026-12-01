if (typeof document !== 'undefined') {
  document.documentElement.dataset.techdevTheme = 'blue';
  document.documentElement.style.colorScheme = 'light';

  try {
    localStorage.removeItem('techdev.workspace.theme.v1');
  } catch {}
}
