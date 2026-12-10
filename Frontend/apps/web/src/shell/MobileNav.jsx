import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Fingerprint, Lock, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { currentNavId } from '../app/nav-access.js';
import { ICONS } from './nav-icons.js';

/** Nav labels live in the nav namespace: packages/i18n, locales/{en,ne}/nav.json. */
const useNavT = () => useTranslation('nav').t;

const TILE_BASE =
  'flex flex-col items-start gap-2.5 rounded-card border p-3 text-sm text-left transition-colors duration-feedback';
const TILE_IDLE =
  `${TILE_BASE} border-border bg-surface text-text hover:border-primary/40 hover:bg-surface-sunken`;
const TILE_ACTIVE = `${TILE_BASE} border-primary bg-primary-soft font-semibold text-text`;
const TILE_LOCKED = `${TILE_BASE} border-border bg-surface text-text-faint`;

const ROW_BASE =
  'flex min-h-11 items-center gap-3 rounded-input px-2.5 text-sm transition-colors duration-feedback';
const ROW_IDLE = `${ROW_BASE} font-medium text-text hover:bg-surface-sunken`;
const ROW_ACTIVE = `${ROW_BASE} bg-nav-active font-semibold text-nav-active-fg`;

/**
 * The hamburger: two bars (the lower one shorter) rather than lucide's three —
 * the same glyph at 20px reads as a control, not a stack of equal lines.
 */
function MenuGlyph() {
  return (
    <svg aria-hidden="true" width="18" height="14" viewBox="0 0 18 14" fill="none">
      <rect x="0" y="2" width="18" height="2" rx="1" fill="currentColor" />
      <rect x="0" y="10" width="12" height="2" rx="1" fill="currentColor" />
    </svg>
  );
}

/** One primary destination. Locked tiles keep their label readable, no dimming. */
function NavTile({ item, icon: Icon, label, hint, current }) {
  const content = (
    <>
      <span className="bg-surface-sunken text-text-muted flex size-8 items-center justify-center rounded-input">
        <Icon aria-hidden="true" size={17} strokeWidth={1.75} />
      </span>
      <span className="truncate">{label}</span>
    </>
  );

  if (item.access === 'locked') {
    return (
      <span className={TILE_LOCKED} aria-disabled="true" title={hint}>
        {content}
      </span>
    );
  }

  return (
    <Link
      to={item.path}
      aria-current={current ? 'page' : undefined}
      className={current ? TILE_ACTIVE : TILE_IDLE}
    >
      {content}
    </Link>
  );
}

/** One secondary row under the group labels. */
function NavRow({ item, icon: Icon, label, hint, current }) {
  if (item.access === 'locked') {
    return (
      <li>
        <span className={ROW_IDLE} aria-disabled="true" title={hint}>
          <Icon aria-hidden="true" size={16} strokeWidth={1.75} className="text-text-faint" />
          <span className="flex-1 truncate">{label}</span>
          <Lock aria-hidden="true" size={13} strokeWidth={1.75} className="text-text-faint" />
        </span>
      </li>
    );
  }

  return (
    <li>
      <Link
        to={item.path}
        aria-current={current ? 'page' : undefined}
        className={current ? ROW_ACTIVE : ROW_IDLE}
      >
        <Icon aria-hidden="true" size={16} strokeWidth={1.75} className="text-text-muted" />
        <span className="flex-1 truncate">{label}</span>
      </Link>
    </li>
  );
}

/**
 * Phone navigation, opened from the hamburger at the top-left of the topbar.
 * The bottom tabs (BottomNav) keep their place; this sheet is the full nav: the
 * four primary destinations as tiles at the top, then every other visible
 * section under its group label.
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
  // Openness is pinned to the route it was opened on, so navigating closes the
  // sheet without an effect that sets state on every pathname change.
  const [openAt, setOpenAt] = useState(null);
  const location = useLocation();
  const open = openAt === location.pathname;
  // Deepest match only, the same rule the desktop rail uses.
  const currentId = currentNavId(
    [...tabs, ...groups.flatMap((group) => group.items)],
    location.pathname,
  );
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const panelRef = useRef(null);

  const close = useCallback(() => {
    setOpenAt(null);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    // Tab stays inside the sheet: the backdrop is not tabbable, so the page
    // behind it must not be reachable while the dialog is open.
    const focusables = () =>
      [...(panelRef.current?.querySelectorAll('a[href], button:not([disabled])') ?? [])].filter(
        (el) => el.tabIndex !== -1,
      );

    const onKey = (event) => {
      if (event.key === 'Escape') {
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !panelRef.current?.contains(active);
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, close]);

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
        onClick={() => setOpenAt(location.pathname)}
        aria-label={t('nav.menu')}
        aria-expanded={open}
        aria-controls="mobile-nav"
        className="border-border bg-surface text-text-muted shadow-1 hover:bg-surface-sunken hover:text-text -ml-1.5 inline-flex size-10 items-center justify-center rounded-full border transition-colors duration-feedback lg:hidden"
      >
        <MenuGlyph />
      </button>

      {open
        ? createPortal(
            <div className="fixed inset-0 z-sheet lg:hidden">
              <button
                type="button"
                aria-label={t('nav.close')}
                tabIndex={-1}
                onClick={close}
                className="swams-fade absolute inset-0 bg-black/50"
              />

              <div
                id="mobile-nav"
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.primary')}
                className="swams-sheet bg-nav-bg border-nav-border absolute inset-y-0 left-0 flex w-[min(21rem,90vw)] flex-col rounded-r-sheet border-r shadow-2"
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
                    className="text-text-muted hover:bg-surface-sunken hover:text-text inline-flex size-9 items-center justify-center rounded-full transition-colors duration-feedback"
                  >
                    <X aria-hidden="true" size={19} strokeWidth={1.75} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-3 py-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    {tabs.map((item) => {
                      const Icon = ICONS[item.icon];
                      return (
                        <NavTile
                          key={item.id}
                          item={item}
                          icon={Icon}
                          label={t(item.labelKey)}
                          hint={t('nav.upgradeHint')}
                          current={item.id === currentId}
                        />
                      );
                    })}
                  </div>

                  {otherGroups.map((group) => (
                    <div key={group.id} className="mt-5">
                      <div className="text-nav-label px-2.5 pb-1 text-xs font-semibold">
                        {t(group.labelKey)}
                      </div>
                      <ul className="grid gap-0.5">
                        {group.items.map((item) => (
                          <NavRow
                            key={item.id}
                            item={item}
                            icon={ICONS[item.icon]}
                            label={t(item.labelKey)}
                            hint={t('nav.upgradeHint')}
                            current={item.id === currentId}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <div
                  className="border-nav-border border-t px-3 py-3"
                  style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
                >
                  <Link
                    to="/attendance"
                    className="border-danger/25 bg-danger-soft/60 text-danger-text hover:bg-danger-soft flex w-full items-center justify-center gap-2 rounded-input border px-3 py-2 text-sm font-medium transition-colors duration-feedback"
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
