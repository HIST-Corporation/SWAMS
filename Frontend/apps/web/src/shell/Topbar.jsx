import { Languages, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IconButton, ThemeToggle } from '@swams/ui';
import { useUiStore } from '../stores/ui.js';
import { NotificationBell } from '../features/notifications/index.js';
import { MobileNav } from './MobileNav.jsx';
import { UserMenu } from './UserMenu.jsx';

/**
 * Topbar (Section 8.4): language, theme, notifications, avatar.
 *
 * The prototype has no floating chrome band — `.main` scrolls and each `.page`
 * opens with its own `.page-header`. So this bar is a transparent utility
 * strip: it holds the account controls on the right and otherwise stays out of
 * the way, and every page renders its own PageHeader underneath.
 *
 * Below `lg` the bar carries the phone nav too: a hamburger on the left opens
 * the MobileNav sheet, with the wordmark beside it because the rail is gone.
 *
 * Command palette, org switcher and the BS/AD toggle arrive with their features
 * (see apps/web/README.md) — no placeholder buttons that do nothing.
 *
 * @param {{ user: object|null, org: object|null, tabs: Array<object>, groups: Array<object> }} props
 */
export function Topbar({ user, org, tabs, groups }) {
  const { t, i18n } = useTranslation();
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);

  const toggleLanguage = () => {
    const next = i18n.language === 'ne' ? 'en' : 'ne';
    i18n.changeLanguage(next);
    try {
      window.localStorage.setItem('swams.language', next);
    } catch {
      /* private mode: in-memory only */
    }
  };

  return (
    <header className="sticky top-0 z-sticky bg-bg/90 px-4 pt-3 backdrop-blur md:px-8">
      <div className="mx-auto flex h-10 w-full max-w-[1280px] items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <MobileNav tabs={tabs} groups={groups} />
          <Link
            to="/dashboard"
            className="font-display text-text truncate text-lg font-extrabold tracking-tight lg:hidden"
          >
            SWA<span className="text-primary">MS</span>
          </Link>
        </div>

        <div className="flex items-center gap-1">
          <IconButton label={t('palette.open')} onClick={() => setPaletteOpen(true)}>
            <Search aria-hidden="true" size={18} strokeWidth={1.75} />
          </IconButton>

          <IconButton
            label={t('language.switch')}
            onClick={toggleLanguage}
            aria-pressed={i18n.language === 'ne'}
          >
            <Languages aria-hidden="true" size={18} strokeWidth={1.75} />
          </IconButton>

          <ThemeToggle />

          <NotificationBell />

          <UserMenu user={user} org={org} />
        </div>
      </div>
    </header>
  );
}
