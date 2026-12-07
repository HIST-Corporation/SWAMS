# @swams/web — SWAMS app (Vite + React 19 PWA)

Staff / manager / HR areas. Structure follows Section 6 exactly:
`app/` (providers, router, nav config, guards, error boundary) · `routes/` (route tree only) ·
`features/*` (one folder per domain, template in Section 6.1) · `shell/` (AppShell, Sidebar,
Topbar, BottomNav, MobileNav) · `lib/` (apiClient, queryClient, keys) · `hooks/` · `mocks/` (MSW) · `styles/`.

## Commands

```bash
pnpm --filter @swams/web dev      # Vite dev server — talks to Backend/ via the /api proxy
pnpm --filter @swams/web build    # production build
pnpm e2e                          # Playwright smoke (desktop 1280 + mobile 360)
```

- **API:** `/api/v1` is proxied to the real backend (`Backend/`, `:4000`); an empty
  `VITE_API_URL` means same-origin. Mocks are an explicit opt-in: `?mock=1` in the browser,
  or `VITE_MOCK=1` for a build. A normal production build cannot ship or run MSW
  (`pnpm check:mock-bundle` proves it); only `VITE_MOCK=1` at build time does, for demo
  deployments that need no API at all.
- **Theme:** pre-paint script in `index.html` (no flash), `ThemeProvider` from `@swams/ui`
  (Light / Dark / System, localStorage + `PATCH /me/preferences`, multi-tab + OS sync).
- **Nav:** one `app/nav.config.js` drives sidebar, bottom tabs and route guards
  (permission → entitlement → release). Locked items render an upgrade affordance, never a
  dead link; hidden items never leave empty groups.
- **States implemented:** shell loading (skeleton), session error (message + request ID +
  retry), offline banner, denied (`NoAccessPage`), 404 (`NotFoundPage`).

## Not built yet (build order)

Auth screens/session machine (2) · punch + offline queue (3) · corrections (4) · leave (5) ·
settings/roles (6) · dashboards/reports (7) · tasks/team/calendar/meetups (8) · messages/video/AI
(10) · command palette, org switcher, BS/AD topbar toggle, PWA service worker.

## Open decisions

`⚠️` map provider, video provider, Expo vs Capacitor — see `docs/FRONTEND_PROMPT.md` §19.
