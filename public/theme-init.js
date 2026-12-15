// Runs before the side panel's first paint (a blocking script in <head>;
// extension pages forbid inline scripts). Applies the theme the panel last
// used so it never flashes the wrong colours while storage loads.
// Keep the key and values in sync with entrypoints/sidepanel/theme.ts.
try {
  var theme = localStorage.getItem('drip:theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch (e) {
  // Follow Chrome's theme until the panel loads its setting.
}
