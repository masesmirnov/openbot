import { createSignal } from "solid-js";

const SHOW_BROWSER_TAB_NOTICES_STORAGE_KEY = "openbot:show-browser-tab-notices";

let unsavedPreference: boolean | undefined;

export function readShowBrowserTabNotices(): boolean {
  if (unsavedPreference !== undefined) return unsavedPreference;
  try {
    return window.localStorage.getItem(SHOW_BROWSER_TAB_NOTICES_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function writeShowBrowserTabNotices(show: boolean): void {
  try {
    window.localStorage.setItem(SHOW_BROWSER_TAB_NOTICES_STORAGE_KEY, String(show));
    unsavedPreference = undefined;
  } catch {
    unsavedPreference = show;
  }
}

const [showBrowserTabNotices, setShowBrowserTabNoticesSignal] = createSignal(readShowBrowserTabNotices());

function readStorageIntoSignal(event: StorageEvent): void {
  if (event.key !== null && event.key !== SHOW_BROWSER_TAB_NOTICES_STORAGE_KEY) return;
  setShowBrowserTabNoticesSignal(readShowBrowserTabNotices());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", readStorageIntoSignal);
  import.meta.hot?.dispose(() => {
    window.removeEventListener("storage", readStorageIntoSignal);
  });
}

export function useShowBrowserTabNotices(): () => boolean {
  return showBrowserTabNotices;
}

export function setShowBrowserTabNotices(show: boolean): void {
  writeShowBrowserTabNotices(show);
  setShowBrowserTabNoticesSignal(show);
}
