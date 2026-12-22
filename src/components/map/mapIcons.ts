import L from 'leaflet';
import { Department, LandStatus } from '../../types/domain';

const SVG_ICON_PATHS: Record<Department, string> = {
  sanitation:
    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><line x1="10" y1="10" x2="10" y2="16"/><line x1="14" y1="10" x2="14" y2="16"/>',
  drainage:
    '<path d="M12 2.5C12 2.5 6 9.5 6 14a6 6 0 0 0 12 0c0-4.5-6-11.5-6-11.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  traffic:
    '<path d="M12 3L2 20h20L12 3z"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  revenue:
    '<polygon points="12 3 3 8 21 8"/><line x1="5" y1="11" x2="5" y2="17"/><line x1="9.5" y1="11" x2="9.5" y2="17"/><line x1="14.5" y1="11" x2="14.5" y2="17"/><line x1="19" y1="11" x2="19" y2="17"/><line x1="3" y1="20" x2="21" y2="20"/>',
};

const OVERDUE_INSPECTION_PATH =
  '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><line x1="12" y1="9" x2="12" y2="13.5"/><line x1="12" y1="16.8" x2="12.01" y2="16.8"/>';

const DEPT_FILL: Record<Department, string> = {
  sanitation: '#b45309',
  drainage: '#1e5c7a',
  traffic: '#c23b22',
  revenue: '#3f6212',
};

/**
 * Refined, crisp civic marker with distinct icon + animated vermilion selection ring.
 */
export function createDepartmentMarkerIcon(
  dept: Department,
  selected: boolean,
  resolved: boolean
): L.DivIcon {
  const fill = resolved ? '#6e737d' : DEPT_FILL[dept];
  const size = selected ? 36 : 28;
  const iconSize = selected ? 17 : 14;
  const cls = selected ? 'civic-marker civic-marker--selected' : 'civic-marker';

  return L.divIcon({
    className: 'civic-marker-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="${cls}" style="width:${size}px;height:${size}px;background:${fill};opacity:${resolved ? 0.6 : 1};">
      <svg xmlns="http://www.w3.org/2000/svg" width="${iconSize}" height="${iconSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${SVG_ICON_PATHS[dept]}
      </svg>
    </div>`,
  });
}

export function createOverdueInspectionIcon(
  selected: boolean,
  variant: 'overdue' | 'critically_overdue' | 'never_inspected' = 'overdue'
): L.DivIcon {
  const isCritical = variant === 'critically_overdue';
  const isNever = variant === 'never_inspected';
  const size = selected ? 36 : isCritical ? 30 : 26;
  const inner = selected ? 15 : 12;
  const border = selected ? '#111214' : isCritical ? '#b42318' : isNever ? '#78716c' : '#b45309';
  const bg = isCritical ? '#fef2f2' : isNever ? '#fafafa' : '#fffbeb';
  const fg = isCritical ? '#b42318' : isNever ? '#4e525a' : '#9a4a06';

  return L.divIcon({
    className: 'ops-overdue-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
      width:${size}px;
      height:${size}px;
      background:${bg};
      color:${fg};
      border:2px ${isNever ? 'dashed' : 'solid'} ${border};
      border-radius:4px;
      transform:rotate(45deg);
      box-shadow:${selected ? '0 0 0 4px rgba(194,59,34,0.22), ' : ''}0 2px 6px rgba(17,18,20,0.22);
      display:flex;
      align-items:center;
      justify-content:center;
    ">
      <svg style="transform:rotate(-45deg);" xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${
          isNever
            ? '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.8-2.5 2-2.5 4"/><line x1="12" y1="17" x2="12.01" y2="17"/>'
            : OVERDUE_INSPECTION_PATH
        }
      </svg>
    </div>`,
  });
}

/**
 * Calm olive-earth land parcel polygons (replaces harsh purple dashed boxes).
 */
export function getLandPolygonStyle(status: LandStatus, selected: boolean): L.PathOptions {
  if (selected) {
    return {
      color: '#3f6212',
      weight: 2.5,
      fillColor: '#4d7c0f',
      fillOpacity: 0.2,
    };
  }
  switch (status) {
    case 'encroached':
      return {
        color: '#b42318',
        weight: 1.75,
        fillColor: '#b42318',
        fillOpacity: 0.1,
        dashArray: '5 4',
      };
    case 'flagged':
      return {
        color: '#b45309',
        weight: 1.75,
        fillColor: '#b45309',
        fillOpacity: 0.09,
        dashArray: '5 4',
      };
    case 'disputed':
      return {
        color: '#4e525a',
        weight: 1.75,
        fillColor: '#78716c',
        fillOpacity: 0.09,
        dashArray: '6 4',
      };
    case 'under_verification':
      return {
        color: '#4d7c0f',
        weight: 1.5,
        fillColor: '#65a30d',
        fillOpacity: 0.08,
        dashArray: '3 4',
      };
    default:
      return {
        color: '#3f6212',
        weight: 1.25,
        fillColor: '#4d7c0f',
        fillOpacity: 0.06,
      };
  }
}

export function createHotspotMarkerIcon(selected: boolean): L.DivIcon {
  const size = selected ? 36 : 30;
  const inner = selected ? 16 : 14;
  return L.divIcon({
    className: 'ops-hotspot-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:#c23b22;
      color:#ffffff;
      border:2.5px solid #ffffff;
      box-shadow:${selected ? '0 0 0 4px rgba(194,59,34,0.28), ' : ''}0 3px 9px rgba(194,59,34,0.34);
      display:flex;
      align-items:center;
      justify-content:center;
    ">
      <svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m17 2 4 4-4 4"/>
        <path d="M3 11v-1a4 4 0 0 1 4-4h14"/>
        <path d="m7 22-4-4 4-4"/>
        <path d="M21 13v1a4 4 0 0 1-4 4H3"/>
      </svg>
    </div>`,
  });
}

export function createClusterIcon(cluster: { getChildCount: () => number }): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count >= 15 ? 40 : count >= 6 ? 34 : 30;
  const variant =
    count >= 15 ? 'ops-cluster-badge--lg' : count >= 6 ? 'ops-cluster-badge--md' : '';
  return L.divIcon({
    html: `<div class="ops-cluster-badge ${variant}">${count}</div>`,
    className: 'ops-cluster-icon',
    iconSize: [size, size],
  });
}
