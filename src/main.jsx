import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import App from "./App.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { SectionPage } from "./pages/SectionPage.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { PrivacyPage } from "./pages/PrivacyPage.jsx";
import { TermsPage } from "./pages/TermsPage.jsx";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { WelcomePage, hasSeenWelcome, isCrawler } from "./pages/WelcomePage.jsx";
import { SECTIONS } from "./lib/sections.js";
import "./index.css";

/**
 * The news, behind the first-visit tour.
 *
 * A first-time visitor to "/" is sent to /welcome once. Leaving that page - by
 * Get started, Skip, or signing in - records the fact, so the same browser is
 * never asked again. Nothing else is gated: a shared link to a section, the
 * legal pages and the sign-in page all open directly, because breaking a deep
 * link is worse than a visitor missing the tour.
 */
function HomeRoute() {
  if (isCrawler() || hasSeenWelcome()) return <HomePage />;
  return <Navigate to="/welcome" replace />;
}

/**
 * Real paths, not hash routes.
 *
 * The old build used "#/videos", which kept working on any static host with no
 * configuration, but search engines ignore everything after "#". That meant
 * only the homepage could ever be indexed, and the seven section pages were
 * invisible.
 *
 * Cloudflare Pages already serves index.html for any unknown path (single-page
 * fallback), so "/videos" and "/videos?page=2" both reach the app directly and
 * deep links still survive a refresh. Pasting an old "#/videos" link is handled
 * by the redirect below, so shared links keep working.
 */
const container = document.getElementById("root");

// "/" on Cloudflare, "/repo/" if this is ever built for a GitHub Pages project
// site. Router paths stay root-relative either way.
const basePath = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

// Someone may still have an old style "#/videos" link bookmarked or shared.
if (window.location.hash.startsWith("#/")) {
  const path = window.location.hash.slice(1);
  window.history.replaceState(null, "", basePath + path + window.location.search);
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <BrowserRouter basename={basePath || "/"}>
      <Routes>
        <Route element={<App />}>
          <Route index element={<HomeRoute />} />
          {SECTIONS.map((section) => (
            <Route
              key={section.slug}
              path={section.slug}
              element={<SectionPage sectionId={section.id} />}
            />
          ))}
          <Route path="login" element={<LoginPage />} />
          {/* The library lives in the Saved panel now. Old links land on the
              home page instead of a dead route. */}
          <Route path="saved" element={<Navigate to="/" replace />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        {/* Outside <App />: the tour has its own header and no site chrome. */}
        <Route path="welcome" element={<WelcomePage />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
