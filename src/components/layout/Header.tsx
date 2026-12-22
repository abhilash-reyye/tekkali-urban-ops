import React, { useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, CircleUserRound, LogOut, MapPin, Plus } from 'lucide-react';
import { Wordmark } from './Wordmark';
import { useOps } from '../../context/OpsContext';
import { useAuth } from '../../context/AuthContext';
import { TEKKALI_LANDMARKS } from '../../data/seedTekkali';
import { ROLE_META } from '../../types/domain';
import { timeAgo } from '../../lib/format';
import { Button, EmptyState, Popover, SearchInput } from '../ui';

export const Header: React.FC = () => {
  const {
    state,
    role,
    accountId,
    activeSection,
    focusMapOn,
    openNewReport,
    setSelectedReportId,
    setSelectedParcelId,
    setSelectedInspectionId,
    setSelectedHotspotId,
    setActiveSection,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useOps();
  const { connectedNotice, userEmail, profile, logout } = useAuth();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const notifBtnRef = useRef<HTMLButtonElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const roleNotifications = useMemo(
    () =>
      state.notifications.filter(
        (n) => !n.targetRole || n.targetRole === 'all' || n.targetRole === role
      ),
    [role, state.notifications]
  );

  // Integrated global search across places, reports, inspections, and land parcels
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { places: [], reports: [], sites: [], parcels: [] };
    const places = TEKKALI_LANDMARKS.filter(
      (lm) => lm.name.toLowerCase().includes(q) || lm.ward.toLowerCase().includes(q)
    ).slice(0, 4);
    const reports = state.reports
      .filter((r) => {
        if (role === 'citizen' && !r.isPublic && r.ownerKey !== accountId) return false;
        return (
          r.id.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.landmark.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
    const sites =
      role === 'citizen'
        ? []
        : state.inspectionLocations
            .filter(
              (l) => l.name.toLowerCase().includes(q) || l.id.toLowerCase().includes(q)
            )
            .slice(0, 3);
    const parcels = state.landParcels
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.surveyNo.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
      )
      .slice(0, 3);
    return { places, reports, sites, parcels };
  }, [accountId, query, role, state.inspectionLocations, state.landParcels, state.reports]);

  const hasResults =
    results.places.length > 0 ||
    results.reports.length > 0 ||
    results.sites.length > 0 ||
    results.parcels.length > 0;

  // Hide desktop top bar on mobile Map view where mobile renders Google-Maps-style floating search capsule
  const hideOnMobileMap = activeSection === 'map';

  return (
    <header
      className={`relative z-[900] h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[#e6e6e2] bg-white px-3.5 lg:flex lg:px-4 ${
        hideOnMobileMap ? 'hidden' : 'flex'
      }`}
    >
      {/* Left: Brand Identity */}
      <div className="flex shrink-0 items-center gap-4 lg:w-[220px]">
        <Wordmark onHome={() => setActiveSection('map')} />
      </div>

      {/* Center: Integrated Global Location & Issue Search */}
      <div className="relative hidden min-w-0 flex-1 max-w-[460px] md:block">
        <SearchInput
          value={query}
          onChange={(v) => {
            setQuery(v);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
          placeholder="Search places, streets, or case IDs in Tekkali..."
          aria-label="Global search"
        />

        {searchOpen && query.trim().length > 0 && (
          <div className="anim-pop absolute inset-x-0 top-[42px] z-[980] max-h-[380px] overflow-y-auto rounded-[8px] border border-[#e6e6e2] bg-white shadow-popover">
            {!hasResults ? (
              <div className="px-3.5 py-4 text-[13px] text-[#6e737d]">
                No matches for “{query.trim()}”.
              </div>
            ) : (
              <div className="divide-y divide-[#efefe9] py-1">
                {results.places.length > 0 && (
                  <div className="py-1">
                    <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-[#6e737d]">
                      Places
                    </div>
                    {results.places.map((lm) => (
                      <button
                        key={lm.name}
                        type="button"
                        onMouseDown={() => {
                          setSearchOpen(false);
                          setQuery('');
                          setSelectedReportId(null);
                          setSelectedParcelId(null);
                          setSelectedInspectionId(null);
                          setActiveSection('map');
                          focusMapOn(lm.coords, 17, lm.name);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[#f6f6f4]"
                      >
                        <span className="flex items-center gap-2 font-medium text-[#111214]">
                          <MapPin className="h-3.5 w-3.5 text-[#6e737d]" />
                          {lm.name}
                        </span>
                        <span className="text-[11px] text-[#6e737d]">{lm.ward}</span>
                      </button>
                    ))}
                  </div>
                )}

                {results.reports.length > 0 && (
                  <div className="py-1">
                    <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-[#6e737d]">
                      Issues
                    </div>
                    {results.reports.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onMouseDown={() => {
                          setSearchOpen(false);
                          setQuery('');
                          setSelectedReportId(r.id);
                          setSelectedParcelId(null);
                          setSelectedInspectionId(null);
                          setActiveSection('map');
                          focusMapOn(r.coordinates, 17, r.landmark);
                        }}
                        className="block w-full px-3 py-2 text-left hover:bg-[#f6f6f4]"
                      >
                        <div className="truncate text-[13px] font-medium text-[#111214]">
                          {r.title}
                        </div>
                        <div className="text-[11.5px] text-[#6e737d] tabular-nums">
                          {r.id} · {r.landmark}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {results.sites.length > 0 && (
                  <div className="py-1">
                    <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-[#6e737d]">
                      Inspections
                    </div>
                    {results.sites.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onMouseDown={() => {
                          setSearchOpen(false);
                          setQuery('');
                          setSelectedInspectionId(loc.id);
                          setActiveSection('map');
                          focusMapOn(loc.coordinates, 17, loc.name);
                        }}
                        className="block w-full px-3 py-2 text-left hover:bg-[#f6f6f4]"
                      >
                        <div className="truncate text-[13px] font-medium text-[#111214]">
                          {loc.name}
                        </div>
                        <div className="text-[11.5px] text-[#6e737d] tabular-nums">
                          {loc.id} · {loc.ward}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {results.parcels.length > 0 && (
                  <div className="py-1">
                    <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-[#6e737d]">
                      Government Land
                    </div>
                    {results.parcels.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={() => {
                          setSearchOpen(false);
                          setQuery('');
                          setSelectedParcelId(p.id);
                          setSelectedReportId(null);
                          setActiveSection('map');
                          focusMapOn(p.center, 17, p.name);
                        }}
                        className="block w-full px-3 py-2 text-left hover:bg-[#f6f6f4]"
                      >
                        <div className="truncate text-[13px] font-medium text-[#111214]">
                          {p.name}
                        </div>
                        <div className="text-[11.5px] text-[#6e737d] tabular-nums">
                          {p.surveyNo}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Primary Report CTA (always 1-click for Guests & Citizens; Officers use workspace CTA) + Notifications + Profile */}
      <div className="flex shrink-0 items-center gap-2">
        {role === 'citizen' && (
          <Button
            variant="primary"
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => openNewReport({ channel: 'citizen_app' })}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Report an issue</span>
          </Button>
        )}

        {profile && (
          <div className="relative">
            <button
              ref={notifBtnRef}
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[#4e525a] transition-colors hover:bg-[#f2f2ef] hover:text-[#111214]"
              title="Notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#c23b22] ring-2 ring-white" />
              )}
            </button>

            <Popover
              open={notifOpen}
              onClose={() => setNotifOpen(false)}
              anchorRef={notifBtnRef}
              align="right"
              widthClass="w-80"
            >
              <div className="flex items-center justify-between border-b border-[#e6e6e2] px-3.5 py-2.5">
                <span className="text-[13px] font-semibold text-[#111214]">
                  Updates{unreadCount > 0 ? ` (${unreadCount})` : ''}
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#c23b22] hover:underline"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark read
                  </button>
                )}
              </div>
              <div className="max-h-80 divide-y divide-[#efefe9] overflow-y-auto">
                {roleNotifications.length === 0 ? (
                  <EmptyState
                    title="All caught up"
                    description="New updates will appear here."
                    className="py-6"
                  />
                ) : (
                  roleNotifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setNotifOpen(false);
                        setActiveSection(n.linkSection);
                        if (n.linkSection === 'map' && n.linkId) {
                          const rep = state.reports.find((r) => r.id === n.linkId);
                          if (rep) {
                            setSelectedReportId(rep.id);
                            focusMapOn(rep.coordinates, 17, rep.landmark);
                          }
                        } else if (n.linkSection === 'reports' && n.linkId) {
                          setSelectedReportId(n.linkId);
                          setSelectedParcelId(null);
                        } else if (n.linkSection === 'inspections' && n.linkId) {
                          setSelectedInspectionId(n.linkId);
                        } else if (n.linkSection === 'recurring' && n.linkId) {
                          setSelectedHotspotId(n.linkId);
                        } else if (n.linkSection === 'land' && n.linkId) {
                          setSelectedParcelId(n.linkId);
                        }
                      }}
                      className={`block w-full px-3.5 py-2.5 text-left transition-colors hover:bg-[#f6f6f4] ${
                        !n.read ? 'bg-[#fdf1ee]/55' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[12.5px] font-medium text-[#111214]">{n.title}</span>
                        <span className="shrink-0 text-[11px] text-[#6e737d] tabular-nums">
                          {timeAgo(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-[#4e525a]">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </Popover>
          </div>
        )}

        {!userEmail ? (
          <a
            href="/login"
            className="header-login inline-flex h-8 items-center rounded-[6px] border border-[#d2d2cc] bg-white px-3 text-[13px] font-medium text-[#111214] whitespace-nowrap transition-colors hover:bg-[#f2f2ef]"
          >
            Log in
          </a>
        ) : (
          <div className="relative">
            <button
              ref={menuBtnRef}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex h-8 items-center gap-2 rounded-[6px] border border-[#e6e6e2] bg-white px-2 text-[12.5px] font-medium text-[#111214] transition-colors hover:bg-[#f2f2ef]"
              aria-label="Account menu"
              aria-expanded={menuOpen}
            >
              <CircleUserRound className="h-[17px] w-[17px] text-[#4e525a]" strokeWidth={1.8} />
              <span className="hidden max-w-[120px] truncate lg:inline">
                {profile?.full_name || ROLE_META[role].shortLabel}
              </span>
            </button>

            <Popover
              open={menuOpen}
              onClose={() => setMenuOpen(false)}
              anchorRef={menuBtnRef}
              align="right"
              widthClass="w-60"
            >
              <div className="border-b border-[#e6e6e2] px-3.5 py-2.5">
                <div className="truncate text-[13px] font-semibold text-[#111214]">
                  {profile?.full_name || userEmail}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6e737d]">
                  {profile ? ROLE_META[role].label : connectedNotice}
                </div>
              </div>
              <div className="p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                  className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-2 text-[13px] font-medium text-[#b42318] hover:bg-[#fdf1ee]"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Log out</span>
                </button>
              </div>
            </Popover>
          </div>
        )}
      </div>
    </header>
  );
};
