// Select the entry point BEFORE any save/load, editor commands, viewer, events or model fetch.
// A malformed design fragment is still view-only. Never merge a snapshot into the editor.
const hash = location.hash;
const shared = hash.startsWith("#design");
window.addEventListener("hashchange", () => {
  // Pasted into a live tab? Start with a fresh document, not both applications.
  if (shared || location.hash.startsWith("#design")) location.reload();
});
export const boot = shared
  ? import("./share-view").then(view => view.openSharedView(hash))
  : import("./app");
