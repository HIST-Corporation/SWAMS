import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Fingerprint, Lock, Menu, X } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ICONS } from './nav-icons.js';

/** Nav labels live in the nav namespace: packages/i18n, locales/{en,ne}/nav.json. */
const useNavT = () => useTranslation('nav').t;

/** The four primary destinations are tiles: bigger targets, one gesture. */
const TILE_IDLE =
  'flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-[13px] font-medium text-text transition-colors duration-feedback hover:border-primary/40 hover:bg-surface-sunken';
const TILE_ACTIVE =
  'flex flex-col gap-2 rounded-card border border-primary bg-primary-soft p-3 text-[13px] font-semibold text-primary-strong';
const TILE_LOCKED =
  'flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-[13px] font-medium text-text-faint';

const ROW_IDLE =
  'flex items-center gap-2.5 rounded-input px-2.5 py-2 text-[13px] font-medium text-nav-text transition-colors duration-feedback hover:bg-surface-sunken hover:text-nav-text-strong';
const ROW_ACTIVE =
  'flex items-center gap-2.5 rounded-input bg-nav-active px-2.5 py-2 text-[13px] font-semibold text-nav-active-fg';

/**
 * Phone navigation, opened from the hamburger at the top-left of the topbar.
 * The bottom tabs (BottomNav) keep their place; this sheet is the full nav: the
 * four primary destinations (Dashboard, Attendance, Tasks, Leave) as tiles at
 * the top, then every other visible section under "More".
 *
 * It renders into `document.body`: the topbar has `backdrop-blur`, which would
 * otherwise become the containing block for the sheet's `position: fixed` and
 * shrink it to the height of the bar.
 *
 * Closed on route change, Escape and the backdrop; the page behind does not
 * scroll while it is open, and focus lands on Close so the keyboard starts
 * inside the sheet rather than behind it.
 *
 * @param {{ tabs: Array<object>, groups: Array<{ id: string, labelKey: string, items: Array<object> }> }} props
 */
export function MobileNav({ tabs, groups }) {
  const t = useNavT();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const triggerRef = useRef(null);
  const closeRef = useRef(null);

  // The tap that navigated is the answer — the sheet gets out of the way.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // The tiles already carry the four primary routes; the rest keep their group labels.
  const tabIds = new Set(tabs.map((item) => item.id));
  const otherGroups = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !tabIds.has(item.id)) }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('nav.menu')}
        aria-expanded={open}
        aria-controls="mobile-nav"
        className="text-text-muted hover:bg-surface-sunken hover:text-text -ml-2 inline-flex size-10 items-center justify-center rounded-input transition-colors duration-feedback lg:hidden"
      >
        <Menu aria-hidden="true" size={20} strokeWidth={1.75} />
      </button>

      {open
        ? createPortal(
            <div className="fixed inset-0 z-sheet lg:hidden">
              <button
                type="button"
                aria-label={t('nav.close')}
                tabIndex={-1}
                onClick={close}
                className="swams-fade absolute inset-0 bg-black/45"
              />

              <div
                id="mobile-nav"
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.primary')}
                className="swams-sheet bg-nav-bg border-nav-border absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col border-r shadow-2"
              >
                <div className="border-nav-border flex items-center justify-between border-b px-4 py-3">
                  <span className="font-display text-text text-lg font-extrabold tracking-tight">
                    SWA<span className="text-primary">MS</span>
                  </span>
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={close}
                    aria-label={t('nav.close')}
                    className="text-text-muted hover:bg-surface-sunken hover:text-text inline-flex size-10 items-center justify-center rounded-input transition-colors duration-feedback"
                  >
                    <X aria-hidden="true" size={20} strokeWidth={1.75} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-3 py-4">
                  <div className="grid grid-cols-2 gap-2">
                    {tabs.map((item) => {
                      const Icon = ICONS[item.icon];
                      const label = t(item.labelKey);
                      if (item.access === 'locked') {
                        return (
                          <span
                            key={item.id}
                            className={TILE_LOCKED}
                            aria-disabled="true"
                            title={t('nav.upgradeHint')}
                          >
                            <Lock aria-hidden="true" size={18} strokeWidth={1.75} />
                            {label}
                          </span>
                        );
                      }
                      return (
                        <NavLink
                          key={item.id}
                          to={item.path}
                          end={item.path === '/'}
                          className={({ isActive }) => (isActive ? TILE_ACTIVE : TILE_IDLE)}
                        >
                          {Icon ? <Icon aria-hidden="true" size={18} strokeWidth={1.75} /> : null}
                          {label}
                        </NavLink>
                      );
                    })}
                  </div>

                  {otherGroups.length > 0 ? (
                    <div className="mt-5">
                      <div className="text-nav-label px-2.5 pb-1 text-[10px] font-semibold tracking-[1.5px] uppercase">
                        {t('nav.more')}
                      </div>
                      {otherGroups.map((group) => (
                        <div key={group.id} className="mb-2">
                          <div className="text-nav-label px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-[1.5px] uppercase">
                            {t(group.labelKey)}
                          </div>
                          <ul className="grid gap-0.5">
                            {group.items.map((item) => {
                              const Icon = ICONS[item.icon];
                              const label = t(item.labelKey);
                              if (item.access === 'locked') {
                                return (
                                  <li key={item.id}>
                                    <span
                                      className={ROW_IDLE}
                                      aria-disabled="true"
                                      title={t('nav.upgradeHint')}
                                    >
                                      <Lock aria-hidden="true" size={15} strokeWidth={1.75} />
                                      {label}
                                    </span>
                                  </li>
                                );
                              }
                              return (
                                <li key={item.id}>
                                  <NavLink
                                    to={item.path}
                                    end={item.path === '/'}
                                    className={({ isActive }) => (isActive ? ROW_ACTIVE : ROW_IDLE)}
                                  >
                                    {Icon ? (
                                      <Icon aria-hidden="true" size={15} strokeWidth={1.75} />
                                    ) : null}
                                    <span className="truncate">{label}</span>
                                  </NavLink>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div
                  className="border-nav-border border-t px-3 py-3"
                  style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
                >
                  <Link
                    to="/attendance"
                    className="border-danger/25 bg-danger-soft/60 text-danger-text hover:bg-danger-soft flex w-full items-center justify-center gap-2 rounded-input border px-3 py-2 text-[13px] font-medium transition-colors duration-feedback"
                  >
                    <Fingerprint aria-hidden="true" size={15} strokeWidth={1.75} />
                    {t('nav.footer.clock')}
                  </Link>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
