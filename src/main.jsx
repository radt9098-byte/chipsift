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
import { SECTIONS } from "./lib/sections.js";
import "./index.css";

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
          <Route index element={<HomePage />} />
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
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
