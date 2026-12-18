import { useEffect, useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { useTheme } from "./hooks/useTheme.js";
import { useAuth } from "./hooks/useAuth.js";
import { useBookmarks } from "./hooks/useBookmarks.js";
import { useHome } from "./hooks/useData.js";
import { SECTIONS, SECTION_BY_SLUG } from "./lib/sections.js";
import { ChromeContext } from "./lib/chrome.js";
import { Header } from "./components/Header.jsx";
import { Footer, SourcesDialog } from "./components/Footer.jsx";
import { SearchOverlay } from "./components/SearchOverlay.jsx";
import { SavedPanel } from "./components/SavedPanel.jsx";

export default function App() {
  const home = useHome();
  const { theme, toggle } = useTheme();
  const auth = useAuth();
  const {
    list: savedList,
    count: savedCount,
    toggle: toggleSaved,
    has: isSaved,
    clear: clearSaved,
    syncing: savedSyncing,
    syncError: savedSyncError,
    healthByUrl: savedHealth,
    checking: savedChecking,
    recheck: recheckSaved,
    folders: savedFolders,
    folderOf: savedFolderOf,
    folderCounts: savedFolderCounts,
    createFolder: createSavedFolder,
    moveToFolder: moveSavedToFolder,
  } = useBookmarks({ signedIn: auth.signedIn, userId: auth.user?.id || null });

  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Checking saved links happens when the panel is first opened, not on page
  // load: it is a nicety, and no visitor should pay for it before asking.
  useEffect(() => {
    if (!savedOpen) return;
    recheckSaved(savedList);
    // Intentionally only on open: re-running as the list changes would probe
    // again every time a story is saved or removed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedOpen]);

  // Global shortcuts: "/" or Cmd/Ctrl+K opens search.
  useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      const typing = target instanceof HTMLElement && /input|textarea|select/i.test(target.tagName);
      if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.key === "/" && !typing) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Returning to the top of a new page is expected; restoring scroll is not.
  const { pathname } = location;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const counts = home.data?.counts || {};
  const activeSlug = pathname.replace(/^\/+/, "").split("/")[0];
  const activeSection = SECTION_BY_SLUG[activeSlug]?.id || null;

  const siteInfo = useMemo(() => {
    const data = home.data;
    return {
      updatedAt: data?.generatedAt || null,
      totals: data?.totals || null,
      meta: data?.meta || null,
      sources: data?.sources || [],
    };
  }, [home.data]);

  const chrome = {
    isSaved,
    onToggleSaved: toggleSaved,
    counts,
    siteInfo,
    auth,
    openSearch: () => setSearchOpen(true),
  };

  return (
    <ChromeContext.Provider value={chrome}>
      <div className="min-h-screen text-slate-900 dark:text-slate-100">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-900 focus:shadow-lg dark:focus:bg-slate-800 dark:focus:text-white"
        >
          Skip to content
        </a>

        <Header
          sections={SECTIONS}
          counts={counts}
          activeSection={activeSection}
          savedCount={savedCount}
          theme={theme}
          auth={auth}
          onToggleTheme={toggle}
          onOpenSaved={() => setSavedOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        <main id="main" key={pathname} className="page-enter">
          <Outlet context={chrome} />
        </main>

        <Footer
          info={siteInfo}
          onOpenSources={() => setSourcesOpen(true)}
          onOpenSaved={() => setSavedOpen(true)}
        />

        <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
        <SavedPanel
          open={savedOpen}
          onClose={() => setSavedOpen(false)}
          items={savedList}
          onRemove={(id) => toggleSaved({ id })}
          onClear={clearSaved}
          auth={auth}
          syncing={savedSyncing}
          syncError={savedSyncError}
          healthByUrl={savedHealth}
          checking={savedChecking}
          onRecheck={recheckSaved}
          folders={savedFolders}
          folderOf={savedFolderOf}
          folderCounts={savedFolderCounts}
          onCreateFolder={createSavedFolder}
          onMoveToFolder={moveSavedToFolder}
        />
        <SourcesDialog
          open={sourcesOpen}
          onClose={() => setSourcesOpen(false)}
          info={siteInfo}
        />
      </div>
    </ChromeContext.Provider>
  );
}
