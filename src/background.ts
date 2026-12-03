const MENU_ID = "compare-with-ai";

function configurePanel(): void {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
}

function installMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Compare with AI",
      contexts: ["selection"],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  configurePanel();
  installMenu();
});

configurePanel();

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || tab?.id == null) return;
  const text = info.selectionText?.trim() ?? "";
  if (!text) return;
  const tabId = tab.id;
  // Open before any await so Chrome still treats this as the click gesture.
  void chrome.sidePanel.open({ tabId });
  void chrome.storage.session.set({ pendingSelection: text });
});
