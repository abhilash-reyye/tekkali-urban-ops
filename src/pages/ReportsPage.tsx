import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import {
  ALL_CATEGORIES,
  Department,
  isReportClosed,
  ReportStatus,
  Severity,
  STATUS_LABELS,
  STATUS_ORDER,
} from '../types/domain';
import { exportReportsCsv, formatShortDate, timeAgo } from '../lib/format';
import {
  DeptBadge,
  ReportStatusBadge,
  SeverityBadge,
} from '../components/layout/StatusPill';
import { FeatureInspector } from '../components/map/FeatureInspector';
import {
  Button,
  EmptyState,
  Input,
  Popover,
  SearchInput,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../components/ui';

const SEV_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export const ReportsPage: React.FC = () => {
  const {
    state,
    role,
    dispatch,
    accountId,
    actorName,
    overlaps,
    openNewReport,
    selectedReportId,
    setSelectedReportId,
    setSelectedParcelId,
    setSelectedInspectionId,
    focusMapOn,
    pushToast,
  } = useOps();

  const moreBtnRef = useRef<HTMLButtonElement>(null);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<Department | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'all' | 'open'>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'severity' | 'priority'>('newest');
  const [moreOpen, setMoreOpen] = useState(false);
  // Start closed so the table breathes cleanly across the full viewport width
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'detail' | 'overlaps'>('detail');

  const roleScopedReports = useMemo(() => {
    if (role === 'citizen') {
      return state.reports.filter((r) => r.ownerKey === accountId);
    }
    if (role === 'field_worker') {
      return state.reports.filter((r) => r.assignedWorkerId === accountId || r.ownerKey === accountId);
    }
    return state.reports;
  }, [role, state.reports]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = roleScopedReports.filter((r) => {
      if (deptFilter !== 'all' && r.department !== deptFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && r.severity !== severityFilter) return false;
      if (statusFilter === 'open' && isReportClosed(r.status)) return false;
      if (statusFilter !== 'all' && statusFilter !== 'open' && r.status !== statusFilter) {
        return false;
      }
      if (dateFilter && r.reportedAt.slice(0, 10) !== dateFilter) return false;
      if (
        q &&
        !(
          r.id.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.landmark.toLowerCase().includes(q) ||
          r.ward.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime();
      }
      if (sortBy === 'severity') {
        return SEV_RANK[b.severity] - SEV_RANK[a.severity];
      }
      if (sortBy === 'priority') {
        return dispatch.scores.get(b.id)!.score - dispatch.scores.get(a.id)!.score;
      }
      return new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime();
    });
  }, [
    categoryFilter,
    dateFilter,
    deptFilter,
    roleScopedReports,
    dispatch,
    search,
    severityFilter,
    sortBy,
    statusFilter,
  ]);

  const selectedReport = useMemo(
    () => roleScopedReports.find((r) => r.id === selectedReportId) || null,
    [roleScopedReports, selectedReportId]
  );

  useEffect(() => {
    if (selectedReport?.id) setInspectorOpen(true);
  }, [selectedReport?.id]);

  const extraFilterCount =
    Number(deptFilter !== 'all') + Number(statusFilter !== 'all') +
    (categoryFilter !== 'all' ? 1 : 0) +
    (severityFilter !== 'all' ? 1 : 0) +
    (dateFilter ? 1 : 0);

  const anyFilterActive =
    Boolean(search.trim()) ||
    extraFilterCount > 0;

  const resetFilters = () => {
    setSearch('');
    setDeptFilter('all');
    setCategoryFilter('all');
    setSeverityFilter('all');
    setStatusFilter('all');
    setDateFilter('');
    setSortBy('newest');
  };

  const openReportDetails = (id: string) => {
    setSelectedReportId(id);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    setInspectorTab('detail');
    setInspectorOpen(true);
  };

  const heading =
    role === 'citizen'
      ? 'My Reports'
      : role === 'field_worker'
      ? 'Assigned Cases'
      : 'Reports';
  const subtitle =
    role === 'citizen'
      ? 'Track your reports and add updates.'
      : role === 'field_worker'
      ? `Cases assigned to ${actorName} and your field logs.`
      : 'Find a report to review its status or assign work.';

  return (
    <div className="flex h-full w-full flex-1 overflow-hidden bg-bg">
      <div className="register flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">
              {heading}
            </h2>
            <p className="mt-0.5 text-[12px] text-text-muted">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {role === 'officer' && filtered.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  exportReportsCsv(filtered);
                  pushToast(`Exported ${filtered.length} records to CSV`, 'success');
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                openNewReport({
                  channel:
                    role === 'field_worker'
                      ? 'field_log'
                      : role === 'citizen'
                      ? 'citizen_app'
                      : 'call_desk',
                })
              }
            >
              <Plus className="h-4 w-4" />
              {role === 'citizen' ? 'Report an issue' : role === 'field_worker' ? 'Field log' : 'New report'}
            </Button>
          </div>
        </div>

        {roleScopedReports.length > 0 && <div className="report-search register-filters flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search ID, issue or place"
            className="w-full sm:w-64"
            aria-label="Search reports"
          />

          <div className="relative">
            <Button
              ref={moreBtnRef}
              variant="secondary"
              size="sm"
              active={moreOpen || extraFilterCount > 0}
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-text-muted" />
              <span>Filters & sort</span>
              {extraFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-white tabular-nums">
                  {extraFilterCount}
                </span>
              )}
            </Button>
            <Popover
              open={moreOpen}
              onClose={() => setMoreOpen(false)}
              anchorRef={moreBtnRef}
              align="left"
              widthClass="w-72"
              title="Filters & sort"
              className="report-filter-panel"
            >
              <div className="space-y-3 p-3 text-[12px]">
                <label className="block">Department
                  <Select
                    value={deptFilter}
                    onChange={(e) => {
                      setDeptFilter(e.target.value as Department | 'all');
                      setCategoryFilter('all');
                    }}
                    className="w-full"
                    aria-label="Filter by department"
                  >
                    <option value="all">All departments</option>
                    <option value="sanitation">Sanitation</option>
                    <option value="drainage">Drainage</option>
                    <option value="traffic">Traffic</option>
                    <option value="revenue">Revenue</option>
                  </Select>
                </label>
                <label className="block">Status
                  <Select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as ReportStatus | 'all' | 'open')}
                    className="w-full"
                    aria-label="Filter by status"
                  >
                    <option value="all">All statuses</option>
                    <option value="open">Open cases</option>
                    {STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_LABELS[st]}
                      </option>
                    ))}
                  </Select>
                </label>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-text-secondary">
                    Category
                  </label>
                  <Select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">All categories</option>
                    {ALL_CATEGORIES.filter(
                      (c) => deptFilter === 'all' || c.department === deptFilter
                    ).map((c) => (
                      <option key={c.category} value={c.category}>
                        {c.category}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-text-secondary">
                    Severity
                  </label>
                  <Select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value as Severity | 'all')}
                  >
                    <option value="all">All severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-text-secondary">
                    Reported date
                  </label>
                  <Input
                    type="date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                  />
                </div>
                <label className="block text-xs">
                  <span className="mb-1 block">Sort reports</span>
                  <Select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as typeof sortBy)}
                    aria-label="Sort reports"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="severity">Highest severity</option>
                    <option value="priority">Highest priority</option>
                  </Select>
                </label>
                <div className="flex items-center justify-between border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[12px] font-medium text-primary hover:underline"
                  >
                    Reset all
                  </button>
                  <Button variant="secondary" size="sm" onClick={() => setMoreOpen(false)}>
                    Done
                  </Button>
                </div>
              </div>
            </Popover>
          </div>

          <div className="ml-auto flex items-center gap-3 text-[12px] text-text-muted">
            {anyFilterActive && (
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            )}
            <span className="tabular-nums">
              {filtered.length} of {roleScopedReports.length}
            </span>
          </div>
        </div>}

        {/* Main Content */}
        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {filtered.length === 0 ? (
            <div className="rounded-[6px] border border-border bg-surface py-6">
              <EmptyState
                title={anyFilterActive ? "No reports match your filters" : "No reports yet"}
                description={anyFilterActive ? "Try a different search or clear the filters." : role === 'field_worker' ? "Your assignments and field logs will appear here." : "New reports will appear here."}
                action={anyFilterActive &&
                  <Button variant="secondary" onClick={resetFilters}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset filters
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              {/* Desktop Clean Table */}
              <div className="register-table">
                <Table className="reports-table min-w-[820px]">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Case ID</TableHeaderCell>
                      <TableHeaderCell>Issue</TableHeaderCell>
                      <TableHeaderCell>Department</TableHeaderCell>
                      <TableHeaderCell>Location</TableHeaderCell>
                      <TableHeaderCell>Severity</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      {role !== 'citizen' && <TableHeaderCell>Assigned to</TableHeaderCell>}
                      <TableHeaderCell>Updated</TableHeaderCell>
                      <TableHeaderCell className="text-right">Map</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filtered.map((r) => {
                      const isSelected = inspectorOpen && selectedReport?.id === r.id;
                      return (
                        <TableRow
                          key={r.id}
                          selected={isSelected}
                          onClick={() => openReportDetails(r.id)}
                          className="cursor-pointer"
                        >
                          <TableCell className="font-medium text-text tabular-nums whitespace-nowrap">
                            {r.id}
                          </TableCell>
                          <TableCell className="max-w-[215px]">
                            <div className="line-clamp-2 text-[13px] font-medium text-text" title={r.title}>
                              {r.title}
                            </div>
                            <div className="truncate text-[11px] text-text-muted">{r.category}</div>
                          </TableCell>
                          <TableCell>
                            <DeptBadge department={r.department} />
                          </TableCell>
                          <TableCell className="max-w-[145px]">
                            <div className="truncate text-text">{r.landmark}</div>
                            <div className="text-[11px] text-text-muted">{r.ward}</div>
                          </TableCell>
                          <TableCell>
                            <SeverityBadge severity={r.severity} />
                      {sortBy === 'priority' && <span className="ml-1 text-xs" title={dispatch.scores.get(r.id)?.reasons.join(' · ')}>{dispatch.scores.get(r.id)?.score}/100</span>}
                          </TableCell>
                          <TableCell>
                            <ReportStatusBadge status={r.status} />
                          </TableCell>
                          {role !== 'citizen' && (
                            <TableCell className="text-text-secondary whitespace-nowrap">
                              {r.assignedTo || <span className="text-text-muted">Unassigned</span>}
                            </TableCell>
                          )}
                          <TableCell className="whitespace-nowrap">
                            <div className="text-text tabular-nums">{timeAgo(r.updatedAt)}</div>
                            <div className="text-[11px] text-text-muted tabular-nums">
                              {formatShortDate(r.reportedAt)}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedReportId(r.id);
                                setSelectedParcelId(null);
                                setSelectedInspectionId(null);
                                focusMapOn(r.coordinates, 17, r.landmark);
                              }}
                              aria-label={`View ${r.id} on map`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              View
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Flat Scannable List */}
              <div className="register-list divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
                {filtered.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => openReportDetails(r.id)}
                    className={`block w-full px-3.5 py-3 text-left transition-colors ${
                      inspectorOpen && selectedReport?.id === r.id
                        ? 'bg-primary-soft/60'
                        : 'hover:bg-surface-muted'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-text-muted tabular-nums">
                        {r.id} · {timeAgo(r.updatedAt)}
                      </span>
                      <ReportStatusBadge status={r.status} />
                    </div>
                    <div className="mt-1 text-[13px] font-medium leading-snug text-text">
                      {r.title}
                    </div>
                    <div className="mt-0.5 text-[12px] text-text-muted">
                      {r.landmark} · {r.ward}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <DeptBadge department={r.department} />
                      <SeverityBadge severity={r.severity} />
                      {sortBy === 'priority' && <span className="ml-1 text-xs" title={dispatch.scores.get(r.id)?.reasons.join(' · ')}>{dispatch.scores.get(r.id)?.score}/100</span>}
                      {role !== 'citizen' && (
                        <span className="ml-auto text-[11px] text-text-secondary">
                          {r.assignedTo || 'Unassigned'}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Shared Right-Side Details Panel */}
      <FeatureInspector
        open={inspectorOpen && !!selectedReport}
        tab={inspectorTab}
        onTabChange={setInspectorTab}
        onClose={() => { setInspectorOpen(false); setSelectedReportId(null); }}
        overlaps={overlaps}
        selectedReport={selectedReport}
        selectedInspection={null}
        showViewOnMapButton
      />
    </div>
  );
};
