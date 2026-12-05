/**
 * Placeholder imagery for demo mode. These are deliberately NOT realistic
 * footage: every frame is a labelled test card stating that no camera is
 * connected, so simulated data can never be mistaken for a live feed.
 */

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function osdTime(t: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
    .format(t)
    .replace(",", "");
}

export function demoCameraFrame(opts: {
  name: string;
  capturedAt: number;
  timeZone: string;
  height?: number;
  offline?: boolean;
}): string {
  const h = Math.min(Math.max(opts.height ?? 360, 120), 1080);
  const w = Math.round((h * 16) / 9);
  const s = h / 360; // scale factor for text
  const name = escapeXml(opts.name);
  const time = escapeXml(osdTime(opts.capturedAt, opts.timeZone));

  const grid: string[] = [];
  for (let x = 0; x <= w; x += 40 * s) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}"/>`);
  for (let y = 0; y <= h; y += 40 * s) grid.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}"/>`);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
  <rect width="${w}" height="${h}" fill="#121316"/>
  <g stroke="#ffffff" stroke-opacity="0.04" stroke-width="1">${grid.join("")}</g>
  <g transform="translate(${w / 2} ${h / 2 - 22 * s}) scale(${s})" fill="none" stroke="#5b5f68" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="-26" y="-16" width="38" height="32" rx="4"/>
    <path d="M12 -6 L28 -14 L28 14 L12 6"/>
    ${opts.offline ? '<path d="M-34 -24 L34 24" stroke="#dc3c3d"/>' : ""}
  </g>
  <text x="${w / 2}" y="${h / 2 + 28 * s}" text-anchor="middle" fill="#c9cbd1" font-size="${15 * s}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-weight="600">${name}</text>
  <text x="${w / 2}" y="${h / 2 + 48 * s}" text-anchor="middle" fill="#8b8f98" font-size="${11 * s}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${opts.offline ? "Camera offline · simulated outage" : "Simulated frame · no camera connected"}</text>
  <rect x="${12 * s}" y="${12 * s}" width="${92 * s}" height="${22 * s}" rx="${4 * s}" fill="#fbb315"/>
  <text x="${58 * s}" y="${27 * s}" text-anchor="middle" fill="#0b0b0b" font-size="${11 * s}" font-weight="700" letter-spacing="1">DEMO DATA</text>
  <text x="${w - 12 * s}" y="${h - 14 * s}" text-anchor="end" fill="#e5e7eb" fill-opacity="0.85" font-size="${12 * s}">${time}</text>
  <text x="${12 * s}" y="${h - 14 * s}" fill="#e5e7eb" fill-opacity="0.85" font-size="${12 * s}">${name.toUpperCase()}</text>
</svg>`;
}

export function demoDetectionThumbnail(opts: { label: string; score?: number; cameraName: string }): string {
  const label = escapeXml(opts.label);
  const camera = escapeXml(opts.cameraName);
  const pct = opts.score !== undefined ? ` ${Math.round(opts.score * 100)}%` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="176" height="132" viewBox="0 0 176 132" font-family="system-ui, -apple-system, Segoe UI, sans-serif">
  <rect width="176" height="132" fill="#121316"/>
  <rect x="44" y="30" width="88" height="66" rx="3" fill="none" stroke="#338ced" stroke-width="2"/>
  <rect x="44" y="18" width="${(label.length + pct.length) * 7 + 12}" height="14" fill="#338ced"/>
  <text x="50" y="29" fill="#ffffff" font-size="10" font-weight="600">${label}${pct}</text>
  <text x="88" y="114" text-anchor="middle" fill="#8b8f98" font-size="10">${camera} · simulated</text>
  <rect x="6" y="6" width="38" height="13" rx="2" fill="#fbb315"/>
  <text x="25" y="16" text-anchor="middle" fill="#0b0b0b" font-size="8" font-weight="700">DEMO</text>
</svg>`;
}
