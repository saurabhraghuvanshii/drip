export default defineBackground(() => {
  // Persisted by Chrome, but set on every worker start so it survives
  // updates and is never left in a stale state.
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => console.error('Restyle: setPanelBehavior failed', error));
});
