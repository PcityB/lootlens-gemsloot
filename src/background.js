/* Toolbar button: toggle the LootLens drawer on the active Gemsloot tab. */
chrome.action.onClicked.addListener(function (tab) {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'LOOTLENS_TOGGLE' }).catch(function () {
    // The active tab is not a Gemsloot page with the content script.
  });
});
