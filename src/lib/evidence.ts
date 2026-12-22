import { Department, LatLng } from '../types/domain';

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const DEPT_ACCENT: Record<Department, string> = {
  sanitation: '#b45309',
  drainage: '#1e5c7a',
  traffic: '#b42318',
  revenue: '#3f6212',
};

/**
 * Builds a compact technical field-capture card (SVG data URI) strictly for
 * demonstration records so evidence slots are visibly functional offline
 * without using misleading external stock photography.
 */
export function buildDemoEvidenceSvg(params: {
  caseId: string;
  department: Department;
  label: string;
  ward: string;
  coords: LatLng;
  capturedDate: string;
}): string {
  const accent = DEPT_ACCENT[params.department];
  const coordText = `${params.coords[0].toFixed(5)}N, ${params.coords[1].toFixed(5)}E`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
    <rect width="480" height="240" fill="#f6f6f4"/>
    <defs>
      <pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e6e6e2" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="480" height="240" fill="url(#g)"/>
    <rect x="0" y="0" width="480" height="30" fill="#111214"/>
    <rect x="0" y="30" width="480" height="3" fill="${accent}"/>
    <text x="14" y="19" fill="#f6f6f4" font-family="monospace" font-size="11" font-weight="700">${xmlEscape(params.caseId)} · FIELD RECORD</text>
    <text x="466" y="19" text-anchor="end" fill="#e6cfa3" font-family="monospace" font-size="9" font-weight="700">DEMO SAMPLE ONLY</text>
    <rect x="18" y="54" width="444" height="122" fill="#ffffff" stroke="#d2d2cc" stroke-width="1"/>
    <line x1="240" y1="74" x2="240" y2="156" stroke="#e6e6e2" stroke-width="1" stroke-dasharray="4 3"/>
    <line x1="160" y1="115" x2="320" y2="115" stroke="#e6e6e2" stroke-width="1" stroke-dasharray="4 3"/>
    <circle cx="240" cy="115" r="22" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="5 3"/>
    <circle cx="240" cy="115" r="4" fill="${accent}"/>
    <text x="240" y="164" text-anchor="middle" fill="#4e525a" font-family="sans-serif" font-size="11" font-weight="600">${xmlEscape(params.label)}</text>
    <rect x="0" y="196" width="480" height="44" fill="#111214" fill-opacity="0.92"/>
    <text x="14" y="214" fill="#f2f2ef" font-family="monospace" font-size="10">${xmlEscape(params.ward)} · ${xmlEscape(coordText)}</text>
    <text x="14" y="229" fill="#a8a095" font-family="monospace" font-size="9">CAPTURED ${xmlEscape(params.capturedDate)} · TEKKALI MUNICIPAL RECORDS (DEMO)</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
