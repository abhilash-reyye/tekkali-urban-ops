import { motionAllowed } from '../../lib/motion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import {
  ArrowLeft,
  ChevronRight,
  CircleUserRound,
  Crosshair,
  Layers,
  LocateFixed,
  Maximize2,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { useOps } from '../../context/OpsContext';
import { TEKKALI_CENTER, TEKKALI_DEFAULT_ZOOM, TEKKALI_LANDMARKS } from '../../data/seedTekkali';
import {
  Department,
  isReportClosed,
  LatLng,
  STATUS_LABELS,
} from '../../types/domain';
import { formatDistance, timeAgo } from '../../lib/format';
import { classifyInspectionLocation, findNearbyReports } from '../../lib/geo';
import { useAuth } from '../../context/AuthContext';
import { DEPT_COLORS, DEPT_LABELS, ReportStatusBadge } from '../layout/StatusPill';
import { Button, EmptyState, Popover, SearchInput, Switch } from '../ui';
import {
  createClusterIcon,
  createDepartmentMarkerIcon,
  createHotspotMarkerIcon,
  createOverdueInspectionIcon,
  getLandPolygonStyle,
} from './mapIcons';
import { FeatureInspector } from './FeatureInspector';

type SheetSnap = 'peek' | 'half' | 'full';
export type MapPanelMode = 'explore' | 'my_reports' | 'worker_next';

export const OperationsMap: React.FC<{ panelMode?: MapPanelMode }> = ({
  panelMode = 'explore',
}) => {
  const {
    state,
    loadingReports,
    role,
    accountId,
    dispatch,
    layers,
    toggleLayer,
    selectedReportId,
    setSelectedReportId,
    selectedParcelId,
    setSelectedParcelId,
    selectedInspectionId,
    setSelectedInspectionId,
    selectedHotspotId,
    setSelectedHotspotId,
    hotspots,
    setActiveSection,
    mapFocusTarget,
    focusMapOn,
    openNewReport,
    mapPickMode,
    setMapPickMode,
    overlaps,
    updateSettings,
    updateAssignmentStatus,
    setActiveInspectLocationId,
    pushToast,
  } = useOps();
  const { userEmail } = useAuth();

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const roadsGroupRef = useRef<L.LayerGroup | null>(null);
  const drainsGroupRef = useRef<L.LayerGroup | null>(null);
  const parcelsGroupRef = useRef<L.LayerGroup | null>(null);
  const overlapsGroupRef = useRef<L.LayerGroup | null>(null);
  const hotspotsGroupRef = useRef<L.LayerGroup | null>(null);
  const nearbyLinksRef = useRef<L.LayerGroup | null>(null);
  const userLocationRef = useRef<L.LayerGroup | null>(null);
  const hoverPinRef = useRef<L.Marker | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const mapPickRef = useRef<boolean>(false);
  const layersBtnRef = useRef<HTMLButtonElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollTop = useRef<number>(0);

  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [deptFilter, setDeptFilter] = useState<Department | 'all'>('all');
  const [layersOpen, setLayersOpen] = useState(false);
  const [clusteringEnabled, setClusteringEnabled] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<'detail' | 'overlaps'>('detail');
  const [previousView, setPreviousView] = useState<{ center: LatLng; zoom: number } | null>(null);
  const [panelDirection, setPanelDirection] = useState<'none' | 'forward' | 'back'>('none');

  // Mobile draggable bottom sheet state
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const dragStartY = useRef<number | null>(null);

  const isStaff = Boolean(accountId) && role !== 'citizen';

  useEffect(() => {
    mapPickRef.current = mapPickMode;
    if (mapPickMode) {
      mapRef.current?.closePopup();
      setSheetSnap('peek');
    }
  }, [mapPickMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mapPickMode) setMapPickMode(false);
      else if (layersOpen) setLayersOpen(false);
      else if (selectedHotspotId) setSelectedHotspotId(null);
      else if (selectedReportId || selectedParcelId || selectedInspectionId) {
        setSelectedReportId(null);
        setSelectedParcelId(null);
        setSelectedInspectionId(null);
        setSheetSnap('peek');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    layersOpen,
    mapPickMode,
    selectedHotspotId,
    selectedInspectionId,
    selectedParcelId,
    selectedReportId,
    setMapPickMode,
    setSelectedHotspotId,
    setSelectedInspectionId,
    setSelectedParcelId,
    setSelectedReportId,
  ]);

  const overdueLocations = useMemo(
    () =>
      state.inspectionLocations
        .map((loc) => ({ loc, st: classifyInspectionLocation(loc) }))
        .filter(
          (x) =>
            x.st.classification === 'overdue' ||
            x.st.classification === 'critically_overdue' ||
            x.st.classification === 'never_inspected'
        ),
    [state.inspectionLocations, dispatch.today]
  );

  // Instant search across open reports + Tekkali landmarks
  const matchingLandmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return TEKKALI_LANDMARKS.filter(
      (lm) => lm.name.toLowerCase().includes(q) || lm.ward.toLowerCase().includes(q)
    ).slice(0, 4);
  }, [searchQuery]);

  const visibleMapReports = useMemo(() => {
    if (loadingReports) return [];
    const q = searchQuery.trim().toLowerCase();
    return state.reports
      .filter((r) => {
        if (panelMode === 'my_reports') {
          if (r.ownerKey !== accountId) return false;
        } else {
          if (isReportClosed(r.status)) return false;
          if (!layers[r.department]) return false;
        }
        if (deptFilter !== 'all' && r.department !== deptFilter) return false;
        if (
          q &&
          !(
            r.title.toLowerCase().includes(q) ||
            r.landmark.toLowerCase().includes(q) ||
            r.id.toLowerCase().includes(q) ||
            r.ward.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q)
          )
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [accountId, deptFilter, layers, loadingReports, panelMode, searchQuery, state.reports]);

  // Field Worker Next Task (Uber-style instant focus)
  const workerNextTask = useMemo(() => {
    if (panelMode !== 'worker_next') return null;
    const tasks = state.assignments
      .filter((a) => a.workerId === accountId && a.status !== 'completed')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const top = tasks[0];
    if (!top) return null;
    const linked = state.reports.find((r) => r.id === top.reportId) || null;
    return { assignment: top, report: linked, remaining: tasks.length - 1 };
  }, [accountId, panelMode, state.assignments, state.reports]);

  const visibleInspections = useMemo(
    () =>
      isStaff && layers.overdueInspections
        ? overdueLocations.filter(({ loc }) => deptFilter === 'all' || loc.department === deptFilter)
        : [],
    [deptFilter, isStaff, layers.overdueInspections, overdueLocations]
  );

  const selectedReport = useMemo(
    () => state.reports.find((r) => r.id === selectedReportId) || null,
    [state.reports, selectedReportId]
  );

  const selectedInspection = useMemo(
    () =>
      state.inspections.find(
        (i) => i.id === selectedInspectionId || i.locationId === selectedInspectionId
      ) || null,
    [state.inspections, selectedInspectionId]
  );

  const hasSelection = Boolean(selectedReport || selectedParcelId || selectedInspection);

  // Open detail view automatically on selection and remember scroll position
  useEffect(() => {
    if (hasSelection) {
      setPanelCollapsed(false);
      setInspectorTab('detail');
      setSheetSnap('half');
      setPanelDirection('forward');
    } else if (panelDirection === 'forward') {
      setPanelDirection('back');
      window.requestAnimationFrame(() => {
        if (listScrollRef.current) {
          listScrollRef.current.scrollTop = savedScrollTop.current;
        }
      });
    }
  }, [hasSelection]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedNearby = useMemo(() => {
    if (!selectedReport) return [];
    return findNearbyReports(
      selectedReport,
      state.reports,
      state.settings.nearbyIssueRadiusMeters || 350,
      6
    );
  }, [selectedReport, state.reports, state.settings.nearbyIssueRadiusMeters]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: TEKKALI_CENTER,
      zoom: TEKKALI_DEFAULT_ZOOM,
      zoomControl: false,
      zoomAnimation: motionAllowed(),
      fadeAnimation: motionAllowed(),
      markerZoomAnimation: motionAllowed(),
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 100 }).addTo(map);

    roadsGroupRef.current = L.layerGroup().addTo(map);
    drainsGroupRef.current = L.layerGroup().addTo(map);
    parcelsGroupRef.current = L.layerGroup().addTo(map);
    overlapsGroupRef.current = L.layerGroup().addTo(map);
    hotspotsGroupRef.current = L.layerGroup().addTo(map);
    nearbyLinksRef.current = L.layerGroup().addTo(map);
    userLocationRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (mapPickRef.current) {
        openNewReport({ coords: [e.latlng.lat, e.latlng.lng] });
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width && entry.contentRect.height) {
        map.invalidateSize({ animate: false, debounceMoveend: true });
      }
    });
    ro.observe(mapContainerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) map.removeLayer(baseTileRef.current);
    baseTileRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
      crossOrigin: true,
    }).addTo(map);
    baseTileRef.current.bringToBack();
  }, []);

  useEffect(() => {
    if (!mapFocusTarget || !mapRef.current) return;
    mapRef.current.flyTo(mapFocusTarget.coords, mapFocusTarget.zoom ?? 17, {
      animate: motionAllowed(),
      duration: 0.5,
    });
  }, [mapFocusTarget]);

  // Staff-only Roads
  useEffect(() => {
    const group = roadsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!isStaff || !layers.roadSegments) return;
    state.roadSegments.forEach((seg) => {
      const color =
        seg.trafficStatus === 'obstructed'
          ? '#b42318'
          : seg.trafficStatus === 'congested'
          ? '#dc2626'
          : seg.trafficStatus === 'moderate'
          ? '#b45309'
          : '#6e737d';
      L.polyline(seg.path, {
        color,
        weight: seg.classification === 'NH-16 Corridor' ? 4 : 2.5,
        opacity: 0.45,
      })
        .bindTooltip(`${seg.name} (${seg.trafficStatus})`, { className: 'ops-tooltip', sticky: true })
        .addTo(group);
    });
  }, [isStaff, layers.roadSegments, state.roadSegments]);

  // Staff-only Drains
  useEffect(() => {
    const group = drainsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!isStaff || !layers.drainLines) return;
    state.drainLines.forEach((dr) => {
      L.polyline(dr.path, {
        color: '#1e5c7a',
        weight: 2.5,
        dashArray: '6 5',
        opacity: 0.68,
      })
        .bindTooltip(`${dr.name} (${dr.condition})`, { className: 'ops-tooltip', sticky: true })
        .addTo(group);
    });
  }, [isStaff, layers.drainLines, state.drainLines]);

  // Government Land polygons (restrained olive earth tone)
  useEffect(() => {
    const group = parcelsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.landParcels) return;
    state.landParcels.forEach((parcel) => {
      const poly = L.polygon(parcel.boundary, getLandPolygonStyle(parcel.status, parcel.id === selectedParcelId));
      poly.bindTooltip(`${parcel.name} (${parcel.surveyNo})`, {
        className: 'ops-tooltip',
        sticky: true,
      });
      poly.on('click', () => {
        if (mapPickRef.current) return;
        setSelectedParcelId(parcel.id);
        setSelectedReportId(null);
        setSelectedInspectionId(null);
      });
      poly.addTo(group);
    });
  }, [layers.landParcels, selectedParcelId, setSelectedInspectionId, setSelectedParcelId, setSelectedReportId, state.landParcels]);

  // Staff-only overlaps
  useEffect(() => {
    const group = overlapsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!isStaff || !layers.overlaps) return;
    overlaps.forEach((ov) => {
      L.circle(ov.center, {
        radius: Math.max(55, state.settings.overlapRadiusMeters * 0.65),
        color: '#c23b22',
        weight: 1.5,
        dashArray: '5 4',
        fillColor: '#c23b22',
        fillOpacity: 0.06,
      })
        .bindTooltip(`${ov.departments.length} departments overlap here`, {
          className: 'ops-tooltip',
          sticky: true,
        })
        .on('click', () => {
          if (mapPickRef.current) return;
          setInspectorTab('overlaps');
          setPanelCollapsed(false);
        })
        .addTo(group);
    });
  }, [isStaff, layers.overlaps, overlaps, state.settings.overlapRadiusMeters]);

  // Nearby connection lines for selected report
  useEffect(() => {
    const group = nearbyLinksRef.current;
    if (!group) return;
    group.clearLayers();
    if (!selectedReport || selectedNearby.length === 0) return;

    L.circle(selectedReport.coordinates, {
      radius: state.settings.nearbyIssueRadiusMeters || 350,
      color: '#c23b22',
      weight: 1,
      dashArray: '3 4',
      fillColor: '#c23b22',
      fillOpacity: 0.03,
      interactive: false,
    }).addTo(group);

    selectedNearby.forEach(({ report: nr, distanceMeters }) => {
      L.polyline([selectedReport.coordinates, nr.coordinates], {
        color: '#4e525a',
        weight: 1.2,
        dashArray: '4 4',
        opacity: 0.4,
        interactive: false,
      }).addTo(group);

      const mid: LatLng = [
        (selectedReport.coordinates[0] + nr.coordinates[0]) / 2,
        (selectedReport.coordinates[1] + nr.coordinates[1]) / 2,
      ];
      L.marker(mid, {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [44, 16],
          iconAnchor: [22, 8],
          html: `<div style="background:#ffffff;border:1px solid #d2d2cc;color:#111214;font-size:10px;font-weight:500;padding:0 4px;border-radius:4px;text-align:center;line-height:14px;white-space:nowrap;">${formatDistance(distanceMeters)}</div>`,
        }),
      }).addTo(group);
    });
  }, [selectedNearby, selectedReport, state.settings.nearbyIssueRadiusMeters]);

  // Markers & clustering
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markersLayerRef.current) {
      map.removeLayer(markersLayerRef.current);
      markersLayerRef.current = null;
    }

    const container: L.LayerGroup = clusteringEnabled
      ? (new MarkerClusterGroup({
          animate: motionAllowed(),
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          maxClusterRadius: 36,
          disableClusteringAtZoom: 18,
          iconCreateFunction: createClusterIcon,
        }) as unknown as L.LayerGroup)
      : L.layerGroup();

    visibleMapReports.forEach((r) => {
      const marker = L.marker(r.coordinates, {
        icon: createDepartmentMarkerIcon(r.department, r.id === selectedReportId, isReportClosed(r.status)),
        zIndexOffset: r.id === selectedReportId ? 700 : r.severity === 'critical' ? 350 : 120,
      });
      marker.bindTooltip(`${r.title} · ${DEPT_LABELS[r.department]}`, {
        className: 'ops-tooltip',
        direction: 'top',
        offset: [0, -16],
      });
      marker.on('click', () => {
        if (mapPickRef.current) return;
        setSelectedReportId(r.id);
        setSelectedParcelId(null);
        setSelectedInspectionId(null);
      });
      container.addLayer(marker);
    });

    visibleInspections.forEach(({ loc, st }) => {
      const marker = L.marker(loc.coordinates, {
        icon: createOverdueInspectionIcon(
          loc.id === selectedInspectionId,
          st.classification as 'overdue' | 'critically_overdue' | 'never_inspected'
        ),
        zIndexOffset: st.classification === 'critically_overdue' ? 420 : 280,
      });
      const labelSuffix =
        st.classification === 'never_inspected' ? 'Never checked' : `${st.daysOverdue}d overdue`;
      marker.bindTooltip(`${loc.name} · ${labelSuffix}`, {
        className: 'ops-tooltip',
        direction: 'top',
        offset: [0, -15],
      });
      marker.on('click', () => {
        if (mapPickRef.current) return;
        setSelectedInspectionId(loc.id);
        setSelectedReportId(null);
        setSelectedParcelId(null);
        setActiveInspectLocationId(loc.id);
      });
      container.addLayer(marker);
    });

    container.addTo(map);
    markersLayerRef.current = container;
  }, [
    clusteringEnabled,
    selectedInspectionId,
    selectedReportId,
    setActiveInspectLocationId,
    setSelectedInspectionId,
    setSelectedParcelId,
    setSelectedReportId,
    visibleInspections,
    visibleMapReports,
  ]);

  // Staff-only recurring hotspots
  useEffect(() => {
    const group = hotspotsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!isStaff || !layers.recurringHotspots) return;
    hotspots
      .filter((h) => h.status !== 'dismissed' && (deptFilter === 'all' || h.department === deptFilter))
      .forEach((h) => {
        L.circle(h.coordinates, {
          radius: 100,
          color: '#c23b22',
          weight: 1.5,
          dashArray: '4 4',
          fillColor: '#c23b22',
          fillOpacity: h.id === selectedHotspotId ? 0.12 : 0.05,
          interactive: false,
        }).addTo(group);
        L.marker(h.coordinates, {
          icon: createHotspotMarkerIcon(h.id === selectedHotspotId),
          zIndexOffset: 520,
        })
          .bindTooltip(`Recurring: ${h.category} (${h.reports.length} reports)`, {
            className: 'ops-tooltip',
            direction: 'top',
            offset: [0, -16],
          })
          .on('click', () => {
            if (mapPickRef.current) return;
            setSelectedHotspotId(h.id);
          })
          .addTo(group);
      });
  }, [deptFilter, hotspots, isStaff, layers.recurringHotspots, selectedHotspotId, setSelectedHotspotId]);

  const setHoverPreview = (coords?: LatLng) => {
    const map = mapRef.current;
    hoverPinRef.current?.remove();
    hoverPinRef.current = null;
    if (!map || !coords) return;
    hoverPinRef.current = L.marker(coords, {
      interactive: false,
      icon: L.divIcon({
        className: '',
        iconSize: [44, 44],
        iconAnchor: [22, 22],
        html: `<div style="width:44px;height:44px;border-radius:9999px;border:2px solid #c23b22;background:rgba(194,59,34,0.12);"></div>`,
      }),
    }).addTo(map);
  };

  const saveCurrentView = () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    setPreviousView({ center: [c.lat, c.lng], zoom: map.getZoom() });
  };

  const selectReport = (r: (typeof visibleMapReports)[number]) => {
    if (listScrollRef.current) savedScrollTop.current = listScrollRef.current.scrollTop;
    saveCurrentView();
    setSelectedReportId(r.id);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    focusMapOn(r.coordinates, 17, r.landmark);
  };

  const closeSelection = () => {
    setSelectedReportId(null);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    setSheetSnap('half');
  };

  const handleReturnPreviousView = () => {
    if (!previousView || !mapRef.current) return;
    mapRef.current.flyTo(previousView.center, previousView.zoom, {
      animate: motionAllowed(),
      duration: 0.45,
    });
    setPreviousView(null);
  };

  const handleResetView = () => {
    setPreviousView(null);
    mapRef.current?.flyTo(TEKKALI_CENTER, TEKKALI_DEFAULT_ZOOM, {
      animate: motionAllowed(),
      duration: 0.45,
    });
    pushToast('Centered on Tekkali', 'info');
  };

  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      pushToast('Location unavailable — recentered on Tekkali.', 'warn');
      handleResetView();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: LatLng = [pos.coords.latitude, pos.coords.longitude];
        const group = userLocationRef.current;
        if (group) {
          group.clearLayers();
          L.circle(coords, {
            radius: Math.min(pos.coords.accuracy || 40, 250),
            color: '#1e5c7a',
            weight: 1,
            fillColor: '#1e5c7a',
            fillOpacity: 0.12,
            interactive: false,
          }).addTo(group);
          L.circleMarker(coords, {
            radius: 7,
            color: '#ffffff',
            weight: 2.5,
            fillColor: '#1e5c7a',
            fillOpacity: 1,
          })
            .bindTooltip('You are here', { className: 'ops-tooltip', direction: 'top' })
            .addTo(group);
        }
        mapRef.current?.flyTo(coords, 16, { animate: motionAllowed(), duration: 0.5 });
      },
      () => {
        pushToast('Location access denied — showing Tekkali.', 'warn');
        handleResetView();
      },
      { timeout: 6000 }
    );
  };

  const handleFitAll = () => {
    if (!mapRef.current) return;
    const pts: LatLng[] = [
      ...visibleMapReports.map((r) => r.coordinates),
      ...visibleInspections.map((x) => x.loc.coordinates),
    ];
    if (pts.length === 0) return pushToast('No visible issues to fit.', 'info');
    saveCurrentView();
    mapRef.current.fitBounds(L.latLngBounds(pts), {
      animate: motionAllowed(),
      maxZoom: 17,
      paddingTopLeft: [48, 48],
      paddingBottomRight: [64, 64],
    });
  };

  const activeMapHotspot = useMemo(
    () => (selectedHotspotId ? hotspots.find((h) => h.id === selectedHotspotId) || null : null),
    [hotspots, selectedHotspotId]
  );

  const handleSheetPointerDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
  };
  const handleSheetPointerUp = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    dragStartY.current = null;
    if (delta < -40) setSheetSnap((s) => (s === 'peek' ? 'half' : 'full'));
    else if (delta > 40) setSheetSnap((s) => (s === 'full' ? 'half' : 'peek'));
  };

  const filterChips: { value: Department | 'all'; label: string; color?: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'sanitation', label: 'Sanitation', color: DEPT_COLORS.sanitation },
    { value: 'drainage', label: 'Drainage', color: DEPT_COLORS.drainage },
    { value: 'traffic', label: 'Traffic', color: DEPT_COLORS.traffic },
    { value: 'revenue', label: 'Land', color: DEPT_COLORS.revenue },
  ];

  const renderIssueList = () => {
    if (loadingReports) {
      return (
        <div className="space-y-3 p-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2 py-1">
              <div className="skeleton h-3 w-24 rounded" />
              <div className="skeleton h-4 w-4/5 rounded" />
              <div className="skeleton h-3 w-1/2 rounded" />
            </div>
          ))}
        </div>
      );
    }

    if (visibleMapReports.length === 0) {
      return (
        <EmptyState
          title="No issues found"
          description={
            searchQuery || deptFilter !== 'all'
              ? 'Try clearing your search or choosing another category.'
              : 'No active reports in this area right now.'
          }
          action={
            searchQuery || deptFilter !== 'all' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDeptFilter('all');
                }}
              >
                Show all
              </Button>
            ) : undefined
          }
        />
      );
    }

    return (
      <div className="divide-y divide-[#efefe9]">
        {visibleMapReports.map((r) => {
          const active = selectedReportId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onMouseEnter={() => setHoverPreview(r.coordinates)}
              onMouseLeave={() => setHoverPreview()}
              onFocus={() => setHoverPreview(r.coordinates)}
              onBlur={() => setHoverPreview()}
              onClick={() => selectReport(r)}
              className={`feed-row group flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#f6f6f4] ${
                active ? 'bg-[#fdf1ee]/65' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium leading-snug text-[#111214] group-hover:text-[#c23b22]">
                  {r.title}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#6e737d]">
                  <span className="truncate">{r.landmark}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={r.updatedAt} className="shrink-0 tabular-nums">
                    {timeAgo(r.updatedAt)}
                  </time>
                </div>
                <div className="mt-1.5">
                  <ReportStatusBadge status={r.status} />
                </div>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#c5c5be] transition-transform group-hover:translate-x-0.5 group-hover:text-[#111214]" />
            </button>
          );
        })}
      </div>
    );
  };

  const panelTitle =
    panelMode === 'my_reports'
      ? 'My Reports'
      : panelMode === 'worker_next'
      ? 'Assigned work'
      : 'Nearby in Tekkali';

  const panelSubtitle =
    panelMode === 'my_reports'
      ? `${visibleMapReports.length} submitted`
      : panelMode === 'worker_next'
      ? workerNextTask
        ? `${workerNextTask.remaining + 1} open`
        : 'All clear'
      : loadingReports
      ? 'Loading…'
      : `${visibleMapReports.length} active`;

  return (
    <div
      data-tiles={state.settings.baseLayer}
      className={`map-shell explore-map relative flex h-full w-full flex-1 overflow-hidden bg-[#edece8] ${
        mapPickMode ? 'map-pick-cursor' : ''
      }`}
    >
      {/* ────────── DESKTOP FLUSH CONTEXTUAL PANEL (docked to left rail) ────────── */}
      <aside
        aria-label={panelTitle}
        className={`relative z-[20] hidden shrink-0 flex-col border-r border-[#e6e6e2] bg-white transition-[width] duration-250 ease-out lg:flex ${
          panelCollapsed ? 'w-0 overflow-hidden border-r-0' : 'w-[348px]'
        }`}
      >
        {!panelCollapsed && (
          <div className="flex h-full w-[348px] flex-col overflow-hidden">
            {hasSelection ? (
              <div className="anim-panel-swap flex h-full flex-col overflow-hidden">
                <FeatureInspector
                  open
                  embedded
                  backLabel={panelMode === 'my_reports' ? 'My Reports' : 'Back to list'}
                  tab={inspectorTab}
                  onTabChange={setInspectorTab}
                  onClose={closeSelection}
                  overlaps={overlaps}
                  selectedReport={selectedReport}
                  selectedInspection={selectedInspection}
                />
              </div>
            ) : (
              <div
                className={`flex h-full flex-col overflow-hidden ${
                  panelDirection === 'back' ? 'anim-panel-back' : ''
                }`}
              >
                {/* Contextual Header */}
                <div className="flex items-start justify-between gap-2 px-4 pb-2 pt-3.5">
                  <div className="min-w-0">
                    <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-[#111214]">
                      {panelTitle}
                    </h1>
                    <p className="mt-0.5 text-[12px] text-[#6e737d] tabular-nums">
                      {panelSubtitle}
                      {isStaff && overdueLocations.length > 0 && panelMode === 'explore' && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            onClick={() => setActiveSection('inspections')}
                            className="font-medium text-[#c23b22] hover:underline"
                          >
                            {overdueLocations.length} overdue checks
                          </button>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPanelCollapsed(true)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-[#6e737d] hover:bg-[#f2f2ef] hover:text-[#111214]"
                    title="Collapse panel"
                    aria-label="Collapse side panel"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </button>
                </div>

                {/* Uber-inspired Next Task Focus Card (Field Worker) */}
                {panelMode === 'worker_next' && (
                  <div className="border-b border-[#e6e6e2] px-4 pb-3.5 pt-1">
                    {workerNextTask ? (
                      <div className="space-y-2.5 rounded-[7px] border border-[#e6e6e2] bg-[#fafafa] p-3">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#c23b22]">
                          <span>Next task</span>
                          <span className="text-[#6e737d] tabular-nums">
                            Due {workerNextTask.assignment.dueDate}
                          </span>
                        </div>
                        <div className="text-[14px] font-semibold leading-snug text-[#111214]">
                          {workerNextTask.assignment.title}
                        </div>
                        {workerNextTask.report && (
                          <div className="text-[12px] text-[#4e525a]">
                            {workerNextTask.report.landmark} · {workerNextTask.report.ward}
                          </div>
                        )}
                        <div className="flex gap-2 pt-0.5">
                          <Button
                            variant="primary"
                            size="sm"
                            className="flex-1"
                            onClick={() => {
                              if (workerNextTask.assignment.status === 'pending' || workerNextTask.assignment.status === 'accepted') {
                                updateAssignmentStatus(workerNextTask.assignment.id, 'in_progress');
                              } else if (workerNextTask.report) {
                                selectReport(workerNextTask.report);
                              }
                            }}
                          >
                            {workerNextTask.assignment.status === 'in_progress'
                              ? 'Open job'
                              : 'Start work'}
                          </Button>
                          {workerNextTask.report && (
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${workerNextTask.report.coordinates[0]},${workerNextTask.report.coordinates[1]}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-[6px] border border-[#d2d2cc] bg-white px-2.5 text-[12.5px] font-medium text-[#111214] hover:bg-[#f2f2ef]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              Route
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-[7px] border border-[#e6e6e2] bg-[#fafafa] px-3 py-3 text-[12.5px] text-[#4e525a]">
                        No assigned tasks waiting. Check <strong>Checks</strong> for overdue stops.
                      </div>
                    )}
                  </div>
                )}

                {/* Panel Search & Clean Underline Filter Tabs */}
                <div className="px-4 pb-2 pt-1">
                  <SearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
                    placeholder={
                      panelMode === 'my_reports' ? 'Filter your reports...' : 'Filter issues...'
                    }
                    aria-label="Filter map issues"
                  />
                  {searchFocused && matchingLandmarks.length > 0 && (
                    <div className="anim-pop mt-1 overflow-hidden rounded-[6px] border border-[#e6e6e2] bg-white shadow-popover">
                      {matchingLandmarks.map((lm) => (
                        <button
                          key={lm.name}
                          type="button"
                          onMouseDown={() => {
                            setSearchQuery(lm.name);
                            saveCurrentView();
                            focusMapOn(lm.coords, 17, lm.name);
                          }}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] hover:bg-[#f6f6f4]"
                        >
                          <span className="font-medium text-[#111214]">{lm.name}</span>
                          <span className="text-[11px] text-[#6e737d]">{lm.ward}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Underline Category Tabs — restrained, zero pill soup */}
                <div className="flex items-center gap-3.5 overflow-x-auto border-b border-[#e6e6e2] px-4 no-scrollbar">
                  {filterChips.map((chip) => {
                    const active = deptFilter === chip.value;
                    return (
                      <button
                        key={chip.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDeptFilter(chip.value)}
                        className={`relative shrink-0 py-2 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                          active ? 'text-[#111214]' : 'text-[#6e737d] hover:text-[#111214]'
                        }`}
                      >
                        {chip.label}
                        {active && (
                          <span
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-[#c23b22]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable Hairline Feed */}
                <div ref={listScrollRef} className="feed-actions flex-1 overflow-y-auto">
                  {!accountId && panelMode === 'explore' && (
                    <div className="flex items-center justify-between gap-2 border-b border-[#efefe9] bg-[#fafafa] px-4 py-2.5 text-[12px] text-[#4e525a]">
                      <span>See something that needs fixing?</span>
                      <button
                        type="button"
                        onClick={() => openNewReport({ channel: 'citizen_app' })}
                        className="shrink-0 font-semibold text-[#c23b22] hover:underline"
                      >
                        Log in to report
                      </button>
                    </div>
                  )}
                  {renderIssueList()}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* ────────── FULL-BLEED INTERACTIVE MAP WORKSPACE ────────── */}
      <div className="relative h-full min-w-0 flex-1 overflow-hidden">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Collapsed Panel Re-open Button (attached cleanly to left edge) */}
        {panelCollapsed && (
          <button
            type="button"
            onClick={() => setPanelCollapsed(false)}
            className="anim-pop absolute left-0 top-3 z-[680] hidden h-9 items-center gap-1.5 rounded-r-[6px] border border-l-0 border-[#d2d2cc] bg-white px-3 text-[12.5px] font-medium text-[#111214] shadow-float hover:bg-[#f6f6f4] lg:inline-flex"
            aria-label="Open side panel"
          >
            <PanelLeftOpen className="h-4 w-4 text-[#c23b22]" />
            <span>{panelTitle}</span>
          </button>
        )}

        {/* Return to Previous Map Location */}
        {previousView && (
          <button
            type="button"
            onClick={handleReturnPreviousView}
            className="anim-pop absolute left-3 top-3 z-[680] hidden h-8 items-center gap-1.5 rounded-[6px] border border-[#d2d2cc] bg-white px-2.5 text-[12px] font-medium text-[#111214] shadow-float hover:bg-[#f6f6f4] lg:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Previous view</span>
          </button>
        )}

        {/* ────────── MOBILE GOOGLE-MAPS-STYLE FLOATING SEARCH CAPSULE ────────── */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[700] space-y-2 lg:hidden">
          <div className="pointer-events-auto flex h-12 items-center gap-2 rounded-[10px] border border-[#e6e6e2] bg-white px-2.5 shadow-float">
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-white"
              style={{ backgroundColor: '#c23b22' }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none">
                <path d="M4 5.5H20V8.5H13.5V19H10.5V8.5H4V5.5Z" fill="currentColor" />
                <circle cx="18" cy="17.5" r="2" fill="currentColor" opacity="0.88" />
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Tekkali..."
              aria-label="Search Tekkali"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-[#111214] placeholder:text-[#6e737d] focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="rounded-[5px] p-1.5 text-[#6e737d] hover:bg-[#f2f2ef]"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : !userEmail ? (
              <a
                href="/login"
                className="header-login shrink-0 rounded-[5px] px-2.5 py-1.5 text-[12.5px] font-semibold text-[#c23b22] hover:bg-[#fdf1ee]"
              >
                Log in
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveSection(role === 'field_worker' ? 'assignments' : 'reports')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[#4e525a] hover:bg-[#f2f2ef]"
                aria-label="Account"
              >
                <CircleUserRound className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="no-scrollbar pointer-events-auto flex gap-1.5 overflow-x-auto pb-0.5">
            {filterChips.map((chip) => {
              const active = deptFilter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDeptFilter(chip.value)}
                  className={`inline-flex h-8 shrink-0 items-center rounded-[6px] border px-3 text-[12.5px] font-medium whitespace-nowrap shadow-sm transition-colors ${
                    active
                      ? 'border-[#111214] bg-[#111214] text-white'
                      : 'border-[#e6e6e2] bg-white text-[#111214]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ────────── GROUPED FLAT MAP UTILITY BAR ────────── */}
        <div
          className={`absolute right-3 flex flex-col overflow-visible rounded-[6px] border border-[#d2d2cc] bg-white max-lg:top-[116px] lg:bottom-[104px] ${
            layersOpen ? 'z-[760]' : 'z-[680]'
          }`}
        >
          <div className="relative">
            <button
              ref={layersBtnRef}
              type="button"
              onClick={() => setLayersOpen((o) => !o)}
              aria-label="Map layers"
              aria-expanded={layersOpen}
              title="Map layers"
              className={`flex h-[34px] w-[34px] items-center justify-center rounded-t-[5px] border-b border-[#e6e6e2] transition-colors ${
                layersOpen
                  ? 'bg-[#fdf1ee] text-[#c23b22]'
                  : 'text-[#111214] hover:bg-[#f2f2ef]'
              }`}
            >
              <Layers className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>

            <Popover
              open={layersOpen}
              onClose={() => setLayersOpen(false)}
              anchorRef={layersBtnRef}
              placement="custom"
              widthClass="w-64"
              title="Map layers"
              className="right-[44px] max-lg:top-0 lg:bottom-0"
            >
            <div className="divide-y divide-[#efefe9] px-3.5 py-1 text-[13px]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#111214]">Government land</span>
                <Switch
                  checked={layers.landParcels}
                  onChange={() => toggleLayer('landParcels')}
                  label="Show government land"
                />
              </div>

              {isStaff && (
                <>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#111214]">Overdue inspections</span>
                    <Switch
                      checked={layers.overdueInspections}
                      onChange={() => toggleLayer('overdueInspections')}
                      label="Show overdue inspections"
                    />
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#111214]">Recurring hotspots</span>
                    <Switch
                      checked={layers.recurringHotspots}
                      onChange={() => toggleLayer('recurringHotspots')}
                      label="Show recurring hotspots"
                    />
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#111214]">Department overlaps</span>
                    <Switch
                      checked={layers.overlaps}
                      onChange={() => toggleLayer('overlaps')}
                      label="Show overlaps"
                    />
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#111214]">Road network</span>
                    <Switch
                      checked={layers.roadSegments}
                      onChange={() => toggleLayer('roadSegments')}
                      label="Show road network"
                    />
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#111214]">Drain lines</span>
                    <Switch
                      checked={layers.drainLines}
                      onChange={() => toggleLayer('drainLines')}
                      label="Show drain lines"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#111214]">Light map style</span>
                <Switch
                  checked={state.settings.baseLayer === 'carto_light'}
                  onChange={(light) =>
                    updateSettings({ baseLayer: light ? 'carto_light' : 'osm' })
                  }
                  label="Light map style"
                />
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#111214]">Group nearby pins</span>
                <Switch
                  checked={clusteringEnabled}
                  onChange={setClusteringEnabled}
                  label="Group nearby pins"
                />
              </div>

              <div className="flex gap-2 py-2.5">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    handleFitAll();
                    setLayersOpen(false);
                  }}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Fit all
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  active={mapPickMode}
                  className="flex-1"
                  onClick={() => {
                    if (accountId) setMapPickMode(!mapPickMode);
                    else openNewReport();
                    setLayersOpen(false);
                  }}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Drop pin
                </Button>
              </div>
            </div>
          </Popover>
        </div>

        <button
          type="button"
          onClick={handleLocateUser}
          aria-label="Find my location"
          title="My location"
          className="flex h-[34px] w-[34px] items-center justify-center border-b border-[#e6e6e2] text-[#111214] transition-colors hover:bg-[#f2f2ef]"
        >
          <LocateFixed className="h-[17px] w-[17px]" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={handleResetView}
          aria-label="Recenter on Tekkali"
          title="Recenter on Tekkali"
          className="flex h-[34px] w-[34px] items-center justify-center rounded-b-[5px] text-[#111214] transition-colors hover:bg-[#f2f2ef]"
        >
          <RotateCcw className="h-[16px] w-[16px]" strokeWidth={1.8} />
        </button>
      </div>

      {/* ────────── PICK-ON-MAP HINT ────────── */}
      {mapPickMode && (
        <div className="anim-pop absolute left-1/2 top-4 z-[750] flex -translate-x-1/2 items-center gap-3 rounded-[6px] bg-[#111214] px-4 py-2 text-[13px] font-medium text-white shadow-popover">
          <span>Tap the map to place a report pin</span>
          <button
            type="button"
            onClick={() => setMapPickMode(false)}
            className="rounded-[4px] p-0.5 opacity-80 hover:opacity-100"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ────────── HOTSPOT POPOVER (Staff only) ────────── */}
      {activeMapHotspot && (
        <div className="anim-pop absolute bottom-4 right-14 z-[720] w-72 max-w-[calc(100vw-32px)] rounded-[8px] border border-[#e6e6e2] bg-white p-4 text-[13px] shadow-popover">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#c23b22]">
                <Repeat className="h-3.5 w-3.5" />
                <span>{activeMapHotspot.reports.length} repeat reports</span>
              </div>
              <div className="mt-0.5 truncate font-semibold text-[#111214]">
                {activeMapHotspot.locationLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHotspotId(null)}
              className="rounded-[5px] p-1 text-[#6e737d] hover:bg-[#f2f2ef]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1.5 text-[12.5px] text-[#4e525a]">{activeMapHotspot.patternSummary}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full"
            onClick={() => {
              setSelectedHotspotId(activeMapHotspot.id);
              setActiveSection('recurring');
            }}
          >
            View details
          </Button>
        </div>
      )}
      </div>

      {/* ────────── MOBILE DRAGGABLE BOTTOM SHEET ────────── */}
      <div
        className={`anim-sheet fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-[710] flex flex-col overflow-hidden rounded-t-[14px] border-t border-[#e6e6e2] bg-white shadow-sheet transition-[height] duration-300 lg:hidden ${
          hasSelection
            ? sheetSnap === 'full'
              ? 'h-[82dvh]'
              : 'h-[58dvh]'
            : sheetSnap === 'full'
            ? 'h-[78dvh]'
            : sheetSnap === 'half'
            ? 'h-[44dvh]'
            : 'h-[132px]'
        }`}
      >
        {hasSelection ? (
          <FeatureInspector
            open
            embedded
            backLabel="Nearby"
            tab={inspectorTab}
            onTabChange={setInspectorTab}
            onClose={closeSelection}
            overlaps={overlaps}
            selectedReport={selectedReport}
            selectedInspection={selectedInspection}
          />
        ) : (
          <>
            <div
              onPointerDown={handleSheetPointerDown}
              onPointerUp={handleSheetPointerUp}
              onClick={() => setSheetSnap((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek'))}
              className="flex shrink-0 cursor-grab flex-col items-center px-4 pb-3 pt-2.5 active:cursor-grabbing"
            >
              <span className="mb-2.5 h-1 w-10 rounded-full bg-[#d2d2cc]" aria-hidden="true" />
              <div className="flex w-full items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[#111214] tabular-nums">
                    {loadingReports ? 'Loading…' : `${visibleMapReports.length} nearby issues`}
                  </div>
                  <div className="text-[12px] text-[#6e737d]">
                    {sheetSnap === 'peek' ? 'Drag up to browse' : 'Tap any issue for details'}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    openNewReport({
                      channel:
                        role === 'field_worker'
                          ? 'field_log'
                          : role === 'citizen'
                          ? 'citizen_app'
                          : 'call_desk',
                    });
                  }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Report</span>
                </Button>
              </div>
            </div>

            {sheetSnap !== 'peek' && (
              <div className="flex-1 overflow-y-auto border-t border-[#efefe9]">
                {renderIssueList()}
              </div>
            )}
          </>
        )}
      </div>

      {/* Silent helper so TS sees STATUS_LABELS as cleanly imported if needed */}
      <span className="sr-only">{STATUS_LABELS.reported}</span>
    </div>
  );
};
