/**
 * Procedural dark-mode SVG generator for github.com/desaiarpit13
 * Design language: Obsidian Swiss Telemetry / Nothing-OS dot-matrix
 * Zero dependencies — run with: node scripts/generate_assets.mjs
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "assets");
mkdirSync(OUT_DIR, { recursive: true });

const USERNAME = "desaiarpit13";
const IS_LIVE = process.argv.includes("--live") || Boolean(process.env.GITHUB_TOKEN);

// Verified fallback snapshot (used when running offline without --live)
const FALLBACK_DATA = {
  repoCount: 5,
  totalStars: 4,
  totalBytes: 1709525,
  memberSince: "Jul 2025",
  syncedLabel: "SNAPSHOT",
  istMinutes: 17 * 60 + 20, // aesthetic default if offline
  year: 2026,
  repoStars: {
    seizurelense: 1,
    jarvis: 1,
    dacctries: 1,
    breatheos: 0,
    orbitalwall: 1,
  },
  langs: [
    { name: "Python", pct: 73.9, color: "#ff642e" },
    { name: "TypeScript", pct: 9.5, color: "#d4d4d8" },
    { name: "JavaScript", pct: 6.5, color: "#a1a1aa" },
    { name: "C++", pct: 5.9, color: "#71717a" },
    { name: "C# / HTML / C / CSS", pct: 4.1, color: "#4a4a55" },
  ],
  recentDays: [
    { date: "2026-12-16", count: 0 },
    { date: "2026-12-17", count: 0 },
    { date: "2026-12-18", count: 0 },
    { date: "2026-12-19", count: 0 },
    { date: "2026-12-20", count: 0 },
    { date: "2026-12-21", count: 0 },
    { date: "2026-12-22", count: 0 },
    { date: "2026-12-23", count: 0 },
    { date: "2026-12-24", count: 0 },
    { date: "2026-12-25", count: 0 },
    { date: "2026-12-26", count: 2 },
    { date: "2026-12-27", count: 5 },
    { date: "2026-12-28", count: 0 },
    { date: "2026-12-29", count: 6 },
  ],
};

const LANG_RAMPS = ["#ff642e", "#d4d4d8", "#a1a1aa", "#71717a", "#4a4a55"];

function getIstNow() {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const d = new Date(istMs);
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return {
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    year: d.getUTCFullYear(),
    stamp: `LIVE · ${String(d.getUTCDate()).padStart(2, "0")} ${months[d.getUTCMonth()]}`,
  };
}

function formatBytesMB(bytes) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

async function fetchRecentActivity(headers) {
  // Primary: public GitHub contributions calendar (matches profile graph exactly, zero auth needed)
  try {
    const res = await fetch(`https://github.com/users/${USERNAME}/contributions`, {
      headers: { "User-Agent": headers["User-Agent"] },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      const html = await res.text();
      const idToDate = {};
      for (const m of html.matchAll(/id="(contribution-day-component-[^"]+)"[^>]*data-date="(\d{4}-\d{2}-\d{2})"/g)) {
        idToDate[m[1]] = m[2];
      }
      for (const m of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="(contribution-day-component-[^"]+)"/g)) {
        idToDate[m[2]] = m[1];
      }
      const days = [];
      for (const m of html.matchAll(/<tool-tip[^>]*for="(contribution-day-component-[^"]+)"[^>]*>([^<]+)<\/tool-tip>/g)) {
        const date = idToDate[m[1]];
        if (!date) continue;
        const cm = m[2].trim().match(/^(\d+)\s+contribution/);
        days.push({ date, count: cm ? Number(cm[1]) : 0 });
      }
      if (days.length >= 14) {
        days.sort((a, b) => a.date.localeCompare(b.date));
        return days.slice(-14);
      }
    }
  } catch (err) {
    console.warn("public calendar fetch failed, trying GraphQL:", err.message);
  }

  // Secondary: GitHub GraphQL contributionCalendar (when GITHUB_TOKEN is available)
  if (process.env.GITHUB_TOKEN) {
    try {
      const q = JSON.stringify({
        query: `{ user(login: "${USERNAME}") { contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount } } } } } }`,
      });
      const res = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: q,
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const json = await res.json();
        const weeks = json?.data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? [];
        const days = weeks
          .flatMap((w) => w.contributionDays || [])
          .map((d) => ({ date: d.date, count: d.contributionCount || 0 }))
          .sort((a, b) => a.date.localeCompare(b.date));
        if (days.length >= 14) return days.slice(-14);
      }
    } catch (err) {
      console.warn("GraphQL calendar fetch failed:", err.message);
    }
  }

  return FALLBACK_DATA.recentDays;
}

async function fetchLiveData() {
  const headers = {
    "User-Agent": `${USERNAME}-profile-generator`,
    Accept: "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const getJson = async (url) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`GitHub API ${res.status} for ${url}`);
    return res.json();
  };

  const [user, repos, recentDays] = await Promise.all([
    getJson(`https://api.github.com/users/${USERNAME}`),
    getJson(`https://api.github.com/users/${USERNAME}/repos?per_page=100&type=owner`),
    fetchRecentActivity(headers),
  ]);

  const ownRepos = repos.filter((r) => !r.fork);
  const projectRepos = ownRepos.filter((r) => r.name.toLowerCase() !== USERNAME.toLowerCase());

  const repoStars = {};
  let totalStars = 0;
  for (const r of ownRepos) {
    const s = r.stargazers_count || 0;
    repoStars[r.name.toLowerCase()] = s;
    totalStars += s;
  }

  // Exact byte-weighted language totals across non-fork project repos
  const langMaps = await Promise.all(projectRepos.map((r) => getJson(r.languages_url)));
  const langTotals = {};
  let totalBytes = 0;
  for (const m of langMaps) {
    for (const [lang, bytes] of Object.entries(m)) {
      if (lang === "Shell") continue; // exclude tiny helper scripts to stay clean
      langTotals[lang] = (langTotals[lang] || 0) + bytes;
      totalBytes += bytes;
    }
  }

  const sorted = Object.entries(langTotals).sort((a, b) => b[1] - a[1]);
  const top4 = sorted.slice(0, 4).map(([name, bytes], i) => ({
    name,
    pct: totalBytes ? (bytes / totalBytes) * 100 : 0,
    color: LANG_RAMPS[i],
  }));
  const rest = sorted.slice(4);
  if (rest.length > 0 && totalBytes > 0) {
    const restBytes = rest.reduce((s, [, b]) => s + b, 0);
    const label =
      rest.length <= 4
        ? rest.map(([n]) => n).join(" / ")
        : `${rest.slice(0, 3).map(([n]) => n).join(" / ")} / +${rest.length - 3}`;
    top4.push({
      name: label,
      pct: (restBytes / totalBytes) * 100,
      color: LANG_RAMPS[4],
    });
  }

  const created = new Date(user.created_at);
  const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const memberSince = `${shortMonths[created.getUTCMonth()]} ${created.getUTCFullYear()}`;
  const ist = getIstNow();

  return {
    repoCount: projectRepos.length,
    totalStars,
    totalBytes,
    memberSince,
    syncedLabel: ist.stamp,
    istMinutes: ist.minutes,
    year: ist.year,
    repoStars,
    langs: top4.length ? top4 : FALLBACK_DATA.langs,
    recentDays,
  };
}

// ---------------------------------------------------------------------------
// Design Tokens
// ---------------------------------------------------------------------------
const W = 840;
const C = {
  bg: "#0a0a0b",
  surface: "#0e0e11",
  surfaceSub: "#0b0b0e",
  chipBg: "#111115",
  border: "#1e1e24",
  borderStrong: "#2a2a33",
  ink: "#f2f2f5",
  inkSoft: "#d4d4d8",
  secondary: "#a1a1aa",
  muted: "#6e6e7a",
  faint: "#50505b",
  ghost: "#23232a",
  accent: "#ff642e", // Signal vermilion-orange (echoes OrbitalWall live dot)
  accentDim: "#c24d1e",
};

const MONO = `"Cascadia Mono", ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace`;
const SANS = `-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif`;
const CM_RATIO = 0.5859; // exact Cascadia Mono Italic advance ratio measured in Chrome
const ACCENT_TEXT = "#ff7a4a"; // refined vermilion-orange for readable text pops on #0a0a0b

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// Render text string with optional inline orange highlight segments: [[phrase, color], ...]
function richText(text, highlights = []) {
  if (!highlights.length) return esc(text);
  let out = "";
  let pos = 0;
  while (pos < text.length) {
    let bestIdx = -1;
    let bestHit = null;
    for (const h of highlights) {
      const idx = text.indexOf(h[0], pos);
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
        bestHit = h;
      }
    }
    if (bestIdx === -1) {
      out += esc(text.slice(pos));
      break;
    }
    if (bestIdx > pos) out += esc(text.slice(pos, bestIdx));
    out += `<tspan fill="${bestHit[1]}">${esc(bestHit[0])}</tspan>`;
    pos = bestIdx + bestHit[0].length;
  }
  return out;
}

// Helper: build clip-path + CSS keyframes + optional cursor for one typing line
function makeTyper({ id, x = 0, y, text, fontSize, startPct, endPct, holdEndPct, dur, maxClipW = 772, showCursor = false, blinkAfter = false, cursorH, cursorYOff }) {
  const chars = text.length;
  const exactW = +(chars * fontSize * CM_RATIO).toFixed(1);
  const clipW = +(exactW + 2).toFixed(1);
  const ch = cursorH ?? +(fontSize * 0.96).toFixed(1);
  const cyOff = cursorYOff ?? +(-(fontSize * 0.75)).toFixed(1);
  const p = (v) => `${v.toFixed(2)}%`;

  const clipDef = `
    <clipPath id="${id}Clip">
      <rect class="${id}-clip" x="${x - 2}" y="${(y - fontSize * 1.0).toFixed(1)}" width="${maxClipW}" height="${(fontSize * 1.52).toFixed(1)}"/>
    </clipPath>`;

  const clipCss = `
    @keyframes ${id}Type {
      0%, ${p(startPct)} { width: 0px; animation-timing-function: steps(${chars}, end); }
      ${p(endPct)} { width: ${clipW}px; animation-timing-function: linear; }
      ${p(endPct + 0.01)}, 99% { width: ${maxClipW}px; }
      100% { width: 0px; }
    }
    .${id}-clip { animation: ${id}Type ${dur} linear infinite; }`;

  let curCss = "";
  let curEl = "";
  if (showCursor) {
    if (!blinkAfter) {
      curCss = `
    @keyframes ${id}Move {
      0%, ${p(startPct)} { transform: translateX(0px); animation-timing-function: steps(${chars}, end); }
      ${p(endPct)}, 100% { transform: translateX(${exactW}px); }
    }
    @keyframes ${id}Vis {
      0%, ${p(Math.max(0, startPct - 0.01))} { opacity: 0; }
      ${p(startPct)}, ${p(holdEndPct)} { opacity: 1; }
      ${p(holdEndPct + 0.01)}, 100% { opacity: 0; }
    }
    .${id}-cur { opacity: 0; animation: ${id}Move ${dur} linear infinite, ${id}Vis ${dur} steps(1, end) infinite; }`;
    } else {
      const blinks = [];
      let bt = endPct + 2;
      let on = false;
      while (bt < 94.5) {
        const bEnd = Math.min(bt + (on ? 3 : 2.2), 95);
        blinks.push(`${p(bt)}, ${p(bEnd)} { opacity: ${on ? 1 : 0.14}; }`);
        bt = bEnd + 0.5;
        on = !on;
      }
      curCss = `
    @keyframes ${id}Move {
      0%, ${p(startPct)} { transform: translateX(0px); animation-timing-function: steps(${chars}, end); }
      ${p(endPct)}, 100% { transform: translateX(${exactW}px); }
    }
    @keyframes ${id}Vis {
      0%, ${p(Math.max(0, startPct - 0.01))} { opacity: 0; }
      ${p(startPct)}, ${p(endPct + 1.5)} { opacity: 1; }
      ${blinks.join("\n      ")}
      95.01%, 100% { opacity: 0; }
    }
    .${id}-cur { opacity: 0; animation: ${id}Move ${dur} linear infinite, ${id}Vis ${dur} steps(1, end) infinite; }`;
    }
    curEl = `<rect class="${id}-cur" x="${x + 2.5}" y="${(y + cyOff).toFixed(1)}" width="${+(fontSize * 0.42).toFixed(1)}" height="${ch}" rx="1" fill="${C.accent}" fill-opacity="0.9"/>`;
  }

  return { clipDef, css: clipCss + curCss, curEl, clipId: `${id}Clip` };
}

// Approximate monospace advance width for crisp chip sizing
const monoWidth = (text, fontSize) => text.length * fontSize * 0.605;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lerpColor(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (u, v) => Math.round(u + (v - u) * Math.max(0, Math.min(1, t)));
  return `#${[c(r1, r2), c(g1, g2), c(b1, b2)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")}`;
}

function windowFrame(height, title, indexTag, opts = {}) {
  const { showBar = true, showDots = true } = opts;
  const bar = showBar
    ? `
  <line x1="0" y1="34" x2="${W}" y2="34" stroke="${C.border}" stroke-width="1"/>
  ${
    showDots
      ? `<g>
    <circle cx="22" cy="17" r="3.4" fill="${C.borderStrong}"/>
    <circle cx="35" cy="17" r="3.4" fill="${C.borderStrong}"/>
    <circle cx="48" cy="17" r="3.4" fill="${C.borderStrong}"/>
  </g>`
      : ""
  }
  <text x="${W / 2}" y="17.5" fill="${C.muted}" font-family='${MONO}' font-size="10.5" letter-spacing="0.6" text-anchor="middle" dominant-baseline="middle">${esc(title)}</text>
  <text x="${W - 22}" y="17.5" fill="${C.faint}" font-family='${MONO}' font-size="9.5" letter-spacing="1.2" text-anchor="end" dominant-baseline="middle">${esc(indexTag)}</text>`
    : "";

  return `
  <rect x="0.5" y="0.5" width="${W - 1}" height="${height - 1}" rx="14" fill="${C.bg}" stroke="${C.border}" stroke-width="1"/>${bar}`;
}

function wrapSvg(height, defs, styles, body, { respectReducedMotion = false } = {}) {
  const prm = respectReducedMotion
    ? `
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; }
    }`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img">
  <defs>${defs}
  </defs>
  <style>
    .mono { font-family: ${MONO}; }
    .sans { font-family: ${SANS}; }
    ${styles}${prm}
  </style>
${body}
</svg>
`;
}

// ---------------------------------------------------------------------------
// 1. HEADER.SVG — Procedural 3D dot-matrix sphere + 24h orbital ring + ID
// ---------------------------------------------------------------------------
function buildHeader(data) {
  const H = 310;
  const cx = 166;
  const cy = 144;

  // Background subtle dot grid pattern (only subtle left fade or entire frame)
  const defs = `
    <pattern id="microgrid" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="10" cy="10" r="0.65" fill="#ffffff" fill-opacity="0.042"/>
    </pattern>
    <radialGradient id="sphereHalo" cx="${cx}" cy="${cy}" r="145" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1d1816" stop-opacity="0.9"/>
      <stop offset="52%" stop-color="#100f11" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${C.bg}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="vRule" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.border}" stop-opacity="0"/>
      <stop offset="20%" stop-color="${C.border}" stop-opacity="1"/>
      <stop offset="80%" stop-color="${C.border}" stop-opacity="1"/>
      <stop offset="100%" stop-color="${C.border}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="cometArc" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${C.accent}" stop-opacity="0"/>
      <stop offset="100%" stop-color="${C.accent}" stop-opacity="0.85"/>
    </linearGradient>
    <radialGradient id="dotGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${C.accent}" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>`;

  // Outer bezel degree ticks
  const bezelR = 110;
  let ticks = "";
  for (let i = 0; i < 48; i++) {
    const deg = i * 7.5 - 90;
    const rad = (deg * Math.PI) / 180;
    const isMajor = i % 12 === 0;
    const isMid = i % 4 === 0;
    const r0 = bezelR;
    const r1 = isMajor ? bezelR + 7 : isMid ? bezelR + 4.5 : bezelR + 2.5;
    const x1 = (cx + Math.cos(rad) * r0).toFixed(2);
    const y1 = (cy + Math.sin(rad) * r0).toFixed(2);
    const x2 = (cx + Math.cos(rad) * r1).toFixed(2);
    const y2 = (cy + Math.sin(rad) * r1).toFixed(2);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${
      isMajor ? C.secondary : C.faint
    }" stroke-opacity="${isMajor ? 0.45 : isMid ? 0.3 : 0.16}" stroke-width="${
      isMajor ? 1.1 : 0.8
    }"/>`;
  }

  // Cardinal 24h markers
  const cardinals = [
    { label: "00", dx: 0, dy: -124 },
    { label: "06", dx: 126, dy: 0 },
    { label: "12", dx: 0, dy: 125 },
    { label: "18", dx: -126, dy: 0 },
  ]
    .map(
      (p) =>
        `<text x="${cx + p.dx}" y="${cy + p.dy}" fill="${C.muted}" font-family='${MONO}' font-size="7.5" letter-spacing="0.8" text-anchor="middle" dominant-baseline="middle">${p.label}</text>`
    )
    .join("");

  // 24-hour LED progress ring (72 precision dots — synced live to Bengaluru IST!)
  const ringR = 92;
  const ringCount = 72;
  const litCutoff = Math.max(3, Math.min(ringCount - 1, Math.round((data.istMinutes / (24 * 60)) * ringCount)));
  let ringDots = "";
  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2 - Math.PI / 2;
    const x = (cx + Math.cos(angle) * ringR).toFixed(2);
    const y = (cy + Math.sin(angle) * ringR).toFixed(2);
    let fill, r, op;
    if (i <= litCutoff) {
      const f = i / litCutoff;
      fill = lerpColor("#42424a", "#f2f2f5", Math.pow(f, 0.72));
      r = (1.15 + 0.55 * f).toFixed(2);
      op = (0.35 + 0.6 * f).toFixed(2);
    } else {
      fill = "#24242b";
      r = "1.05";
      op = "0.55";
    }
    ringDots += `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" fill-opacity="${op}"/>`;
  }

  // Procedural 3D Lambertian-lit dot-matrix sphere (homage to OrbitalWall!)
  const sphereR = 64;
  const step = 7.4;
  // Light vector (upper-right-front, normalized)
  const rawL = [0.58, -0.44, 0.68];
  const lenL = Math.hypot(...rawL);
  const L = rawL.map((v) => v / lenL);
  // Halfway vector for subtle Blinn-Phong specular glint (view = [0, 0, 1])
  const rawH = [L[0], L[1], L[2] + 1];
  const lenH = Math.hypot(...rawH);
  const Hvec = rawH.map((v) => v / lenH);

  let sphereDots = "";
  const gridRange = Math.floor(sphereR / step);
  for (let gy = -gridRange; gy <= gridRange; gy++) {
    for (let gx = -gridRange; gx <= gridRange; gx++) {
      const dx = gx * step;
      const dy = gy * step;
      const d2 = dx * dx + dy * dy;
      if (d2 > (sphereR - 1.2) * (sphereR - 1.2)) continue;
      const nx = dx / sphereR;
      const ny = dy / sphereR;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      // Diffuse + gentle ambient + Fresnel rim + delicate specular
      const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const spec = Math.pow(Math.max(0, nx * Hvec[0] + ny * Hvec[1] + nz * Hvec[2]), 18);
      const rim = Math.pow(1 - nz, 3.0) * 0.22;
      const edgeFade = Math.min(1, (sphereR - Math.sqrt(d2)) / 5.5);

      const intensity = Math.min(1, 0.08 + diff * 0.84 + spec * 0.42 + rim);
      const dotR = (0.48 + intensity * 1.98) * (0.65 + 0.35 * edgeFade);
      const color = lerpColor("#1e1e24", "#f4f4f6", Math.pow(intensity, 1.05));
      const opacity = (0.38 + intensity * 0.62) * (0.45 + 0.55 * edgeFade);

      sphereDots += `<circle cx="${(cx + dx).toFixed(2)}" cy="${(cy + dy).toFixed(2)}" r="${dotR.toFixed(2)}" fill="${color}" fill-opacity="${opacity.toFixed(2)}"/>`;
    }
  }

  // Comet trail arc (short trailing arc right behind top of orbital rotator)
  const arcDeg = 38;
  const startRad = ((-90 - arcDeg) * Math.PI) / 180;
  const endRad = (-90 * Math.PI) / 180;
  const ax1 = (cx + Math.cos(startRad) * ringR).toFixed(2);
  const ay1 = (cy + Math.sin(startRad) * ringR).toFixed(2);
  const ax2 = (cx + Math.cos(endRad) * ringR).toFixed(2);
  const ay2 = (cy + Math.sin(endRad) * ringR).toFixed(2);

  // Subtle fading comet tail dots
  let tailDots = "";
  for (let t = 1; t <= 10; t++) {
    const a = ((-90 - t * 3.6) * Math.PI) / 180;
    const tx = (cx + Math.cos(a) * ringR).toFixed(2);
    const ty = (cy + Math.sin(a) * ringR).toFixed(2);
    const op = ((1 - t / 11) * 0.65).toFixed(2);
    const r = (2.1 - t * 0.12).toFixed(2);
    tailDots += `<circle cx="${tx}" cy="${ty}" r="${r}" fill="${C.accent}" fill-opacity="${op}"/>`;
  }

  // Subtle left-to-right typewriter reveals inside the right terminal column (14s loop)
  const hTypers = [
    makeTyper({ id: "hdR0", x: 90, y: 200, text: "ECE Undergrad · Acharya Institute", fontSize: 11.2, startPct: 2.5, endPct: 12.5, holdEndPct: 13.5, dur: "14s", maxClipW: 340, showCursor: true, cursorYOff: -4.8 }),
    makeTyper({ id: "hdR1", x: 90, y: 223, text: "Electrochemistry · Local AI · Firmware", fontSize: 11.2, startPct: 14.0, endPct: 25.5, holdEndPct: 26.5, dur: "14s", maxClipW: 340, showCursor: true, cursorYOff: -4.8 }),
    makeTyper({ id: "hdR2", x: 90, y: 246, text: "BioForge Winner · AIR 44 NEC, IIT Bombay", fontSize: 11.2, startPct: 27.0, endPct: 39.0, holdEndPct: 40.0, dur: "14s", maxClipW: 340, showCursor: true, cursorYOff: -4.8 }),
    makeTyper({ id: "hdCmd", x: 16, y: 276, text: "./profile --status ready", fontSize: 11.6, startPct: 41.0, endPct: 49.5, holdEndPct: 95.0, dur: "14s", maxClipW: 380, showCursor: true, blinkAfter: true, cursorYOff: -5.0 }),
  ];

  const defsWithClips = defs + hTypers.map((t) => t.clipDef).join("");

  const styles = `
    @keyframes pulseDot { 0%, 100% { opacity: 0.95; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.86); } }
    @keyframes haloBreathe { 0%, 100% { opacity: 0.72; } 50% { opacity: 0.28; } }
    @keyframes hdFade { 0%, 95% { opacity: 1; } 99%, 100% { opacity: 0; } }
    .pulse-dot { transform-origin: 3px 68px; animation: pulseDot 3.2s ease-in-out infinite; }
    .halo { animation: haloBreathe 4.2s ease-in-out infinite; }
    .hd-fade { animation: hdFade 14s ease-in-out infinite; }
    .mono-it { font-family: ${MONO}; font-style: italic; }
    ${hTypers.map((t) => t.css).join("")}
  `;

  const body = `
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${C.bg}" stroke="${C.border}" stroke-width="1"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="13.5" fill="url(#microgrid)"/>
  <rect x="1" y="1" width="335" height="${H - 2}" rx="13.5" fill="url(#sphereHalo)"/>

  <!-- Registration corner marks -->
  <text x="24" y="25" class="mono" fill="${C.faint}" font-size="9" letter-spacing="1.2">SYS · ORBITAL</text>
  <text x="${W - 24}" y="25" class="mono" fill="${C.faint}" font-size="9" letter-spacing="1.2" text-anchor="end">00 / ID</text>

  <!-- Left: OrbitalWall-inspired procedural dot-matrix instrument -->
  <g>
    <circle cx="${cx}" cy="${cy}" r="${bezelR}" fill="none" stroke="${C.border}" stroke-width="0.9" stroke-opacity="0.9"/>
    <circle cx="${cx}" cy="${cy}" r="74" fill="none" stroke="${C.border}" stroke-width="0.7" stroke-dasharray="2 4" stroke-opacity="0.7"/>
    ${ticks}
    ${cardinals}
    ${ringDots}
    ${sphereDots}
    <!-- Whisper-slow live orbital comet (36s/rev, calm & hypnotic) -->
    <g>
      <animateTransform attributeName="transform" type="rotate" from="260 ${cx} ${cy}" to="620 ${cx} ${cy}" dur="36s" repeatCount="indefinite"/>
      <path d="M ${ax1} ${ay1} A ${ringR} ${ringR} 0 0 1 ${ax2} ${ay2}" fill="none" stroke="${C.accent}" stroke-width="1.4" stroke-opacity="0.28" stroke-linecap="round"/>
      ${tailDots}
      <circle class="halo" cx="${cx}" cy="${cy - ringR}" r="11" fill="url(#dotGlow)"/>
      <circle cx="${cx}" cy="${cy - ringR}" r="3.1" fill="${C.accent}"/>
      <circle cx="${cx}" cy="${cy - ringR}" r="1.2" fill="#ffe4d6"/>
    </g>
    <text x="${cx}" y="294" class="mono" fill="${C.muted}" font-size="8.2" letter-spacing="1.3" text-anchor="middle">12.97°N  77.59°E</text>
  </g>

  <!-- Hairline divider -->
  <line x1="336" y1="42" x2="336" y2="${H - 42}" stroke="url(#vRule)" stroke-width="1"/>

  <!-- Right: Editorial identity + Cascadia Mono Italic terminal metadata -->
  <g transform="translate(370, 0)">
    <circle class="pulse-dot" cx="3" cy="68" r="2.8" fill="${C.accent}"/>
    <text x="14" y="68.5" class="mono" fill="${C.muted}" font-size="10" letter-spacing="1.6" dominant-baseline="middle">DESAIARPIT13  ·  BENGALURU, IN</text>

    <text x="-1" y="122" class="sans" fill="${C.ink}" font-size="48" font-weight="600" letter-spacing="-1.6">Arpit Desai</text>
    <text x="1" y="150" class="mono-it" fill="${C.secondary}" font-size="12" font-style="italic">${richText("Battery Systems · Edge AI · Embedded Hardware", [["Edge AI", ACCENT_TEXT]])}</text>

    <line x1="0" y1="173" x2="428" y2="173" stroke="${C.border}" stroke-width="1"/>

    <g class="mono-it" font-size="11.2" dominant-baseline="middle">
      <text x="0" y="200" fill="${C.muted}" font-style="italic">role</text>
      <text x="74" y="200" fill="${C.faint}" font-style="italic">/</text>

      <text x="0" y="223" fill="${C.muted}" font-style="italic">focus</text>
      <text x="74" y="223" fill="${C.faint}" font-style="italic">/</text>

      <text x="0" y="246" fill="${C.muted}" font-style="italic">honors</text>
      <text x="74" y="246" fill="${C.faint}" font-style="italic">/</text>

      <text x="0" y="276" fill="${C.accent}" font-style="normal" font-size="12">$</text>

      <g class="hd-fade">
        <text x="90" y="200" fill="${C.inkSoft}" font-style="italic" clip-path="url(#${hTypers[0].clipId})">${esc("ECE Undergrad · Acharya Institute")}</text>
        <text x="90" y="223" fill="${C.inkSoft}" font-style="italic" clip-path="url(#${hTypers[1].clipId})">${richText("Electrochemistry · Local AI · Firmware", [["Local AI", ACCENT_TEXT]])}</text>
        <text x="90" y="246" fill="${C.inkSoft}" font-style="italic" clip-path="url(#${hTypers[2].clipId})">${richText("BioForge Winner · AIR 44 NEC, IIT Bombay", [["BioForge Winner", ACCENT_TEXT], ["AIR 44", ACCENT_TEXT]])}</text>
        <text x="16" y="276" fill="${C.secondary}" font-size="11.6" font-style="italic" clip-path="url(#${hTypers[3].clipId})">${richText("./profile --status ready", [["ready", ACCENT_TEXT]])}</text>
        ${hTypers.map((t) => t.curEl).join("\n        ")}
      </g>
    </g>
  </g>
`;

  return wrapSvg(H, defsWithClips, styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// 2. ABOUT.SVG — Terminal dossier with Cascadia Mono Italic typewriter reveal
// ---------------------------------------------------------------------------
function buildAbout() {
  const H = 224;
  const BIO_FONT = `"Cascadia Mono", ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace`;
  const FONT_SIZE = 14;
  const CHAR_W = 8.203; // exact Cascadia Mono advance width at 14px

  const lines = [
    {
      y: 0,
      text: "I work on projects ranging from AI assistants and web tools to battery systems and IoT",
      fill: C.inkSoft,
      highlights: [
        ["AI assistants", ACCENT_TEXT],
        ["battery systems", ACCENT_TEXT],
        ["IoT", ACCENT_TEXT],
      ],
    },
    {
      y: 23,
      text: "Interested in electronics, software and exploring new technologies.",
      fill: C.inkSoft,
      highlights: [],
    },
    {
      y: 46,
      text: "Just learning, building and figuring things out.",
      fill: C.secondary,
      highlights: [["building", ACCENT_TEXT]],
    },
  ];

  // Seamless 14s loop timeline (~35ms/char, uniform typing pace):
  //   0.0% –  1.8% (0.00s – 0.25s)  prompt pause
  //   1.8% – 23.3% (0.25s – 3.26s)  line 1 types left→right (86 chars)
  //  24.7% – 41.5% (3.46s – 5.81s)  line 2 types left→right (67 chars)
  //  42.9% – 54.9% (6.01s – 7.69s)  line 3 types left→right (48 chars)
  //  54.9% – 95.0% (7.69s – 13.30s) hold full bio + calm blinking cursor
  //  95.0% – 99.0% (13.30s – 13.86s) subtle fade out & reset
  const timing = [
    { start: 1.8, end: 23.3, holdEnd: 24.6 },
    { start: 24.7, end: 41.5, holdEnd: 42.8 },
    { start: 42.9, end: 54.9, holdEnd: 95.0 },
  ];

  const DUR = "14s";
  const pct = (v) => `${v.toFixed(2)}%`;

  const meta = lines.map((l, i) => {
    const chars = l.text.length;
    const exactW = +(chars * CHAR_W).toFixed(1);
    const clipW = +(exactW + 2).toFixed(1); // matches x="-2" so each step ends at k * CHAR_W
    const endX = exactW;
    return { ...l, i, chars, width: clipW, endX, ...timing[i] };
  });

  const clipDefs = meta
    .map(
      (m) => `
    <clipPath id="aboutClip${m.i}">
      <rect class="about-clip-${m.i}" x="-2" y="${m.y - 14}" width="772" height="21"/>
    </clipPath>`
    )
    .join("");

  const clipCss = meta
    .map(
      (m) => `
    @keyframes typeClip${m.i} {
      0%, ${pct(m.start)} { width: 0px; animation-timing-function: steps(${m.chars}, end); }
      ${pct(m.end)} { width: ${m.width}px; animation-timing-function: linear; }
      ${pct(m.end + 0.01)}, 99% { width: 772px; }
      100% { width: 0px; }
    }
    .about-clip-${m.i} {
      animation: typeClip${m.i} ${DUR} linear infinite;
    }`
    )
    .join("");

  const cursorCss = meta
    .map((m) => {
      const isLast = m.i === meta.length - 1;
      if (!isLast) {
        return `
    @keyframes curMove${m.i} {
      0%, ${pct(m.start)} { transform: translateX(0px); animation-timing-function: steps(${m.chars}, end); }
      ${pct(m.end)}, 100% { transform: translateX(${m.endX}px); }
    }
    @keyframes curVis${m.i} {
      0%, ${pct(m.start - 0.01)} { opacity: 0; }
      ${pct(m.start)}, ${pct(m.holdEnd)} { opacity: 1; }
      ${pct(m.holdEnd + 0.01)}, 100% { opacity: 0; }
    }
    .about-cur-${m.i} {
      opacity: 0;
      animation: curMove${m.i} ${DUR} linear infinite, curVis${m.i} ${DUR} steps(1, end) infinite;
    }`;
      }
      return `
    @keyframes curMove${m.i} {
      0%, ${pct(m.start)} { transform: translateX(0px); animation-timing-function: steps(${m.chars}, end); }
      ${pct(m.end)}, 100% { transform: translateX(${m.endX}px); }
    }
    @keyframes curVis${m.i} {
      0%, ${pct(m.start - 0.01)} { opacity: 0; }
      ${pct(m.start)}, 57% { opacity: 1; }
      59%, 61% { opacity: 0.14; }
      63%, 66% { opacity: 1; }
      68%, 70% { opacity: 0.14; }
      72%, 75% { opacity: 1; }
      77%, 79% { opacity: 0.14; }
      81%, 84% { opacity: 1; }
      86%, 88% { opacity: 0.14; }
      90%, 95% { opacity: 1; }
      95.01%, 100% { opacity: 0; }
    }
    .about-cur-${m.i} {
      transform: translateX(${m.endX}px);
      animation: curMove${m.i} ${DUR} linear infinite, curVis${m.i} ${DUR} steps(1, end) infinite;
    }`;
    })
    .join("");

  const styles = `
    .bio {
      font-family: ${BIO_FONT};
      font-style: italic;
      font-size: ${FONT_SIZE}px;
    }
    @keyframes bioFade {
      0%, 95% { opacity: 1; }
      99%, 100% { opacity: 0; }
    }
    .bio-group { animation: bioFade ${DUR} ease-in-out infinite; }
    ${clipCss}
    ${cursorCss}
  `;

  const pills = [
    { num: "01", label: "ENERGY & CELLS", active: true },
    { num: "02", label: "LOCAL AI & VISION", active: false },
    { num: "03", label: "EMBEDDED SYSTEMS", active: false },
  ];
  let px = 34;
  const pillSvg = pills
    .map((p) => {
      const text = `${p.num}  ${p.label}`;
      const pw = Math.ceil(monoWidth(text, 9.8) + 34);
      const stroke = p.active ? C.accent : C.borderStrong;
      const strokeOp = p.active ? "0.42" : "0.9";
      const fill = p.active ? C.accent : C.chipBg;
      const fillOp = p.active ? "0.07" : "1";
      const svg = `
    <g transform="translate(${px}, 172)">
      <rect width="${pw}" height="24" rx="5" fill="${fill}" fill-opacity="${fillOp}" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="0.9"/>
      <text x="11" y="12.5" class="mono" font-size="9.5" letter-spacing="0.8" dominant-baseline="middle">
        <tspan fill="${p.active ? C.accent : C.muted}">${esc(p.num)}</tspan>
        <tspan dx="6" fill="${C.inkSoft}">${esc(p.label)}</tspan>
      </text>
    </g>`;
      px += pw + 10;
      return svg;
    })
    .join("");

  const textLines = meta
    .map(
      (m) => `
    <text x="0" y="${m.y}" fill="${m.fill}" font-style="italic" clip-path="url(#aboutClip${m.i})">${richText(m.text, m.highlights)}</text>`
    )
    .join("");

  const cursors = meta
    .map(
      (m) => `
    <rect class="about-cur-${m.i}" x="3" y="${m.y - 10.5}" width="6" height="13.5" rx="1" fill="${C.accent}" fill-opacity="0.9"/>`
    )
    .join("");

  const body = `${windowFrame(H, "~ / about.md", "01 / BIO")}
  <g transform="translate(34, 62)" class="mono">
    <text x="0" y="0" font-size="12" fill="${C.accent}" dominant-baseline="middle">$</text>
    <text x="16" y="0" font-size="12" fill="${C.secondary}" dominant-baseline="middle">cat ~/about.md</text>
  </g>

  <g transform="translate(34, 96)" class="bio bio-group">${textLines}${cursors}
  </g>

  <line x1="34" y1="158" x2="${W - 34}" y2="158" stroke="${C.border}" stroke-width="1"/>
  ${pillSvg}
  <text x="${W - 34}" y="184.5" class="mono" font-size="9.5" letter-spacing="1.1" fill="${C.faint}" text-anchor="end" dominant-baseline="middle">OFFLINE-FIRST · EST. 2025</text>
`;

  return wrapSvg(H, clipDefs, styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// 3. PROJECTS.SVG — Symmetrical 2x3 Swiss index + Cascadia Mono Italic typing
// ---------------------------------------------------------------------------
function buildProjects(data) {
  const H = 362;
  const padX = 24;
  const padTop = 52;
  const gap = 12;
  const cardW = (W - padX * 2 - gap) / 2; // 390
  const cardH = 90;

  const starLabel = (repo, fallback) => {
    const n = data.repoStars?.[repo.toLowerCase()] ?? 0;
    return n > 0 ? `★ ${n}` : fallback;
  };

  const items = [
    {
      idx: "01",
      title: "SeizureLens",
      badge: "WINNER",
      badgeAccent: true,
      line1: "Offline clinical video & EEG evidence workbench",
      line2: "for safer epilepsy prescribing · BioForge DSC.",
      hl1: [],
      hl2: [["BioForge DSC", ACCENT_TEXT]],
      meta: "TypeScript · Python · MediaPipe",
      right: starLabel("seizurelense", "WINNER"),
      highlight: true,
    },
    {
      idx: "02",
      title: "JARVIS",
      badge: null,
      line1: "Floating desktop orb with offline Whisper STT,",
      line2: "local Qwen3.5 reasoning & Kokoro neural TTS.",
      hl1: [["Whisper STT", ACCENT_TEXT]],
      hl2: [],
      meta: "Python · Ollama · SQLite",
      right: starLabel("jarvis", "LOCAL AI"),
    },
    {
      idx: "03",
      title: "Voltix Pro",
      badge: null,
      line1: "Battery discharge analyzer for capacity, energy,",
      line2: "DC internal resistance & phase segmentation.",
      hl1: [],
      hl2: [["DC internal resistance", ACCENT_TEXT]],
      meta: "Python · PySide6 · NumPy",
      right: starLabel("dacctries", "DESKTOP"),
    },
    {
      idx: "04",
      title: "BreatheOS",
      badge: null,
      line1: "ESP32 air-quality firmware with sensor logging,",
      line2: "local database, OLED HUD & web dashboard.",
      hl1: [["ESP32", ACCENT_TEXT]],
      hl2: [],
      meta: "C++ · C · ESP32",
      right: starLabel("breatheos", "FIRMWARE"),
    },
    {
      idx: "05",
      title: "OrbitalWall",
      badge: null,
      line1: "Nothing-OS inspired 24-hour dot-matrix live",
      line2: "wallpaper with comet trail & hourly crossfades.",
      hl1: [["dot-matrix", ACCENT_TEXT]],
      hl2: [],
      meta: "C# · Dot-Matrix · Windows",
      right: starLabel("orbitalwall", "WINDOWS"),
    },
    {
      idx: "06",
      title: "Beyond Code",
      badge: "HONORS",
      badgeAccent: false,
      line1: "AIR 44, NEC (E-Cell IIT Bombay) · BioForge Winner",
      line2: "Best Delegate, UIS MUN '25 · HM '26 & Mock Parl.",
      hl1: [["AIR 44", ACCENT_TEXT], ["BioForge Winner", ACCENT_TEXT]],
      hl2: [],
      meta: "Core · AIMUNSOC · IED Cell",
      right: "LEADERSHIP",
      recessed: true,
    },
  ];

  // Calm 16s loop: row-by-row left→right typewriter across the 6 cards
  const allDefs = [];
  const allCss = [];
  const cards = items
    .map((item, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = padX + col * (cardW + gap);
      const y = padTop + row * (cardH + gap);

      // Pair cards slightly staggered inside each row so it feels alive & calm
      const baseStart = 2.0 + row * 15.5 + col * 2.5;
      const t1 = makeTyper({
        id: `pj${i}a`,
        x: 18,
        y: 43.5,
        text: item.line1,
        fontSize: 10,
        startPct: baseStart,
        endPct: baseStart + 6.8,
        holdEndPct: baseStart + 7.2,
        dur: "16s",
        maxClipW: 356,
        showCursor: true,
        cursorH: 9.6,
        cursorYOff: -4.2,
      });
      const t2 = makeTyper({
        id: `pj${i}b`,
        x: 18,
        y: 58,
        text: item.line2,
        fontSize: 10,
        startPct: baseStart + 7.4,
        endPct: baseStart + 14.0,
        holdEndPct: baseStart + 14.8,
        dur: "16s",
        maxClipW: 356,
        showCursor: true,
        cursorH: 9.6,
        cursorYOff: -4.2,
      });
      allDefs.push(t1.clipDef, t2.clipDef);
      allCss.push(t1.css, t2.css);

      const bg = item.recessed ? C.surfaceSub : C.surface;
      const border = item.highlight ? "#3a251d" : C.border;

      let badgeSvg = "";
      if (item.badge) {
        const bw = Math.ceil(monoWidth(item.badge, 8.2) + 14);
        const bx = cardW - 18 - bw;
        const bFill = item.badgeAccent ? C.accent : "#18181d";
        const bFillOp = item.badgeAccent ? "0.11" : "1";
        const bStroke = item.badgeAccent ? C.accent : C.borderStrong;
        const bStrokeOp = item.badgeAccent ? "0.45" : "0.9";
        const bText = item.badgeAccent ? C.accent : C.secondary;
        badgeSvg = `
      <rect x="${bx}" y="13" width="${bw}" height="17" rx="3.5" fill="${bFill}" fill-opacity="${bFillOp}" stroke="${bStroke}" stroke-opacity="${bStrokeOp}" stroke-width="0.8"/>
      <text x="${bx + bw / 2}" y="22" class="mono" font-size="8.2" letter-spacing="0.9" fill="${bText}" text-anchor="middle" dominant-baseline="middle">${esc(item.badge)}</text>`;
      } else {
        badgeSvg = `
      <text x="${cardW - 18}" y="21.5" class="mono" font-size="10" fill="${C.muted}" text-anchor="end" dominant-baseline="middle">↗</text>`;
      }

      const pip = item.highlight
        ? `<circle cx="18" cy="21.5" r="2.2" fill="${C.accent}"/>`
        : "";
      const idxX = item.highlight ? 26 : 18;
      const titleX = item.highlight ? 48 : 40;

      return `
    <g transform="translate(${x}, ${y})">
      <rect width="${cardW}" height="${cardH}" rx="9" fill="${bg}" stroke="${border}" stroke-width="1"/>
      ${pip}
      <text x="${idxX}" y="22" class="mono" font-size="10" fill="${item.highlight ? C.accent : C.muted}" dominant-baseline="middle">${item.idx}</text>
      <text x="${titleX}" y="22" class="mono-it" font-size="12.6" font-weight="600" fill="${C.ink}" font-style="italic" letter-spacing="-0.2" dominant-baseline="middle">${esc(item.title)}</text>
      ${badgeSvg}
      <g class="pj-fade">
        <text x="18" y="43.5" class="mono-it" font-size="10" font-style="italic" fill="${C.secondary}" dominant-baseline="middle" clip-path="url(#${t1.clipId})">${richText(item.line1, item.hl1)}</text>
        <text x="18" y="58" class="mono-it" font-size="10" font-style="italic" fill="${C.secondary}" dominant-baseline="middle" clip-path="url(#${t2.clipId})">${richText(item.line2, item.hl2)}</text>
        ${t1.curEl}
        ${t2.curEl}
      </g>
      <line x1="18" y1="71" x2="${cardW - 18}" y2="71" stroke="${C.border}" stroke-width="0.7" stroke-opacity="0.7"/>
      <text x="18" y="81" class="mono-it" font-size="8.9" font-style="italic" fill="${C.muted}" dominant-baseline="middle">${esc(item.meta)}</text>
      <text x="${cardW - 18}" y="81" class="mono-it" font-size="8.6" font-style="italic" letter-spacing="0.5" fill="${item.highlight ? ACCENT_TEXT : C.faint}" text-anchor="end" dominant-baseline="middle">${esc(item.right)}</text>
    </g>`;
    })
    .join("");

  const styles = `
    .mono-it { font-family: ${MONO}; font-style: italic; }
    @keyframes pjFade { 0%, 95% { opacity: 1; } 99%, 100% { opacity: 0; } }
    .pj-fade { animation: pjFade 16s ease-in-out infinite; }
    ${allCss.join("")}
  `;

  const body = `${windowFrame(H, "~ / projects", "02 / INDEX")}
  ${cards}
`;
  return wrapSvg(H, allDefs.join(""), styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// 4. STACK.SVG — Cascadia Mono Italic toolkit with streaming row reveal
// ---------------------------------------------------------------------------
function buildStack() {
  const H = 222;
  const rows = [
    {
      label: "LANGUAGES",
      items: [
        { t: "Python", hi: true },
        { t: "C++", hi: true },
        { t: "TypeScript", hi: true },
        { t: "JavaScript" },
        { t: "C#" },
        { t: "C" },
        { t: "SQL" },
      ],
    },
    {
      label: "AI & VOICE",
      items: [
        { t: "Ollama", hi: true },
        { t: "Qwen3.5" },
        { t: "faster-whisper" },
        { t: "Kokoro TTS" },
        { t: "MediaPipe" },
        { t: "Claude Code" },
        { t: "Antigravity" },
      ],
    },
    {
      label: "DATA & APPS",
      items: [
        { t: "PySide6", hi: true },
        { t: "Pandas" },
        { t: "NumPy" },
        { t: "Matplotlib" },
        { t: "SQLite" },
        { t: "Vite" },
      ],
    },
    {
      label: "HARDWARE",
      items: [
        { t: "ESP32", hi: true },
        { t: "Arduino Uno" },
        { t: "DHT22" },
        { t: "MQ-135" },
        { t: "MPU6050" },
        { t: "RFID" },
        { t: "I2C OLED" },
      ],
    },
  ];

  const startY = 58;
  const rowStep = 38;
  const chipStartX = 158;
  const rowDefs = [];
  const rowCss = [];

  const rowSvgs = rows
    .map((row, ri) => {
      const y = startY + ri * rowStep;
      const st = 2.0 + ri * 9.0;
      const en = st + 11.0;
      rowDefs.push(`
    <clipPath id="stRow${ri}Clip">
      <rect class="st-row-${ri}" x="${chipStartX - 2}" y="${y - 4}" width="660" height="32"/>
    </clipPath>`);
      rowCss.push(`
    @keyframes stReveal${ri} {
      0%, ${st.toFixed(2)}% { width: 0px; animation-timing-function: steps(28, end); }
      ${en.toFixed(2)}%, 99% { width: 660px; }
      100% { width: 0px; }
    }
    .st-row-${ri} { animation: stReveal${ri} 14s linear infinite; }`);

      let cx = chipStartX;
      const chips = row.items
        .map((it) => {
          const w = Math.ceil(monoWidth(it.t, 10.2) + 20);
          const stroke = it.hi ? C.accent : C.borderStrong;
          const strokeOp = it.hi ? "0.42" : "0.75";
          const fill = it.hi ? C.accent : C.chipBg;
          const fillOp = it.hi ? "0.08" : "1";
          const textColor = it.hi ? ACCENT_TEXT : C.inkSoft;
          const el = `
      <rect x="${cx}" y="${y}" width="${w}" height="24" rx="5" fill="${fill}" fill-opacity="${fillOp}" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="0.9"/>
      <text x="${cx + w / 2}" y="${y + 12.5}" class="mono-it" font-size="10.2" font-style="italic" fill="${textColor}" text-anchor="middle" dominant-baseline="middle">${esc(it.t)}</text>`;
          cx += w + 8;
          return el;
        })
        .join("");

      const divider =
        ri < rows.length - 1
          ? `<line x1="34" y1="${y + 31}" x2="${W - 34}" y2="${y + 31}" stroke="${C.border}" stroke-width="0.7" stroke-opacity="0.55"/>`
          : "";

      return `
    <g>
      <text x="34" y="${y + 12.5}" class="mono-it" font-size="9.4" font-style="italic" letter-spacing="1.2" fill="${C.muted}" dominant-baseline="middle">${esc(row.label)}</text>
      <g class="st-fade" clip-path="url(#stRow${ri}Clip)">
        ${chips}
      </g>
      ${divider}
    </g>`;
    })
    .join("");

  const styles = `
    .mono-it { font-family: ${MONO}; font-style: italic; }
    @keyframes stFade { 0%, 95% { opacity: 1; } 99%, 100% { opacity: 0; } }
    .st-fade { animation: stFade 14s ease-in-out infinite; }
    ${rowCss.join("")}
  `;

  const body = `${windowFrame(H, "~ / stack", "03 / TOOLKIT")}
  ${rowSvgs}
`;
  return wrapSvg(H, rowDefs.join(""), styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// 5. STATS.SVG — Telemetry + Cascadia Mono Italic typing + animated bars
// ---------------------------------------------------------------------------
function buildStats(data) {
  const H = 264;
  const defs = "";

  // Left: Live GitHub metrics + electrochemical discharge curve Easter egg
  const metrics = [
    ["public repos", String(data.repoCount), "indexed", true],
    ["codebase size", formatBytesMB(data.totalBytes), "all repos", false],
    ["stars earned", String(data.totalStars), "github api", true],
    ["member since", data.memberSince, `@${USERNAME}`, false],
  ];

  const mDefs = [];
  const mCss = [];
  const metricRows = metrics
    .map(([k, v, meta, hi], i) => {
      const y = 68 + i * 21.5;
      const st = 2.0 + i * 8.0;
      const tVal = makeTyper({
        id: `smV${i}`,
        x: 166,
        y,
        text: v,
        fontSize: 11.4,
        startPct: st,
        endPct: st + 6.5,
        holdEndPct: st + 7.2,
        dur: "14s",
        maxClipW: 110,
        showCursor: true,
        cursorYOff: -4.8,
      });
      mDefs.push(tVal.clipDef);
      mCss.push(tVal.css);
      return `
      <text x="34" y="${y}" class="mono-it" font-size="11" font-style="italic" fill="${C.muted}" dominant-baseline="middle">${esc(k)}</text>
      <g class="sm-fade">
        <text x="166" y="${y}" class="mono-it" font-size="11.4" font-weight="600" font-style="italic" fill="${hi ? ACCENT_TEXT : C.ink}" dominant-baseline="middle" clip-path="url(#${tVal.clipId})">${esc(v)}</text>
        ${tVal.curEl}
      </g>
      <text x="358" y="${y}" class="mono-it" font-size="9.2" font-style="italic" fill="${C.faint}" text-anchor="end" dominant-baseline="middle">${esc(meta)}</text>`;
    })
    .join("");

  // Real 14-day GitHub contribution bar graph (rises with work, drops on idle days)
  const days = (data.recentDays?.length ? data.recentDays : FALLBACK_DATA.recentDays).slice(-14);
  const total14 = days.reduce((s, d) => s + d.count, 0);
  const maxCount = Math.max(1, ...days.map((d) => d.count));
  const chartX = 34;
  const chartW = 324; // 34..358
  const baseY = 226;
  const maxBarH = 38; // keeps space for tiny value labels below header line (y=167)
  const barGap = 6.6;
  const actBarW = (chartW - barGap * (days.length - 1)) / days.length; // ~17.0px

  const shortMon = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const fmtDay = (iso) => {
    const [, m, d] = iso.split("-");
    return `${d} ${shortMon[Number(m) - 1]}`;
  };
  const firstLabel = days[0]?.date ? fmtDay(days[0].date) : "14D AGO";
  const midLabel = days[Math.floor(days.length / 2)]?.date ? fmtDay(days[Math.floor(days.length / 2)].date) : "7D AGO";

  const activityBars = days
    .map((d, i) => {
      const bx = +(chartX + i * (actBarW + barGap)).toFixed(1);
      const isIdle = d.count === 0;
      const ratio = d.count / maxCount;
      const bh = isIdle ? 2.5 : Math.max(7, +(ratio * maxBarH).toFixed(1));
      const by = +(baseY - bh).toFixed(1);
      const isPeak = !isIdle && d.count === maxCount;
      const fill = isIdle ? "#23232a" : lerpColor("#7a3219", C.accent, Math.pow(ratio, 0.8));
      const st = 8.0 + i * 2.2;
      const en = st + 12.0;
      mCss.push(`
    @keyframes actRise${i} {
      0%, ${st.toFixed(2)}% { transform: scaleY(0); animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1); }
      ${en.toFixed(2)}%, 95% { transform: scaleY(1); }
      99%, 100% { transform: scaleY(0); }
    }
    @keyframes actLbl${i} {
      0%, ${(st + 6.0).toFixed(2)}% { opacity: 0; }
      ${(en + 1.0).toFixed(2)}%, 95% { opacity: 1; }
      99%, 100% { opacity: 0; }
    }
    .act-bar-${i} { transform-origin: 0px ${baseY}px; animation: actRise${i} 14s linear infinite; }
    .act-lbl-${i} { opacity: 0; animation: actLbl${i} 14s ease-out infinite; }`);
      const countLbl = !isIdle
        ? `<text class="act-lbl-${i} mono-it" x="${(bx + actBarW / 2).toFixed(1)}" y="${(by - 5).toFixed(1)}" font-size="7.4" font-style="italic" fill="${isPeak ? ACCENT_TEXT : C.secondary}" text-anchor="middle">${d.count}</text>`
        : "";
      return `
      <rect class="act-bar-${i}" x="${bx}" y="${by}" width="${actBarW.toFixed(1)}" height="${bh}" rx="${isIdle ? 1 : 2.5}" fill="${fill}"/>
      ${countLbl}`;
    })
    .join("");

  // Right: Exact byte-weighted language distribution from GitHub API
  const langs = data.langs;

  const barX = 420;
  const barW = 386;

  const subTyper = makeTyper({
    id: "smSub",
    x: barX,
    y: 66,
    text: "Byte-weighted across public repositories",
    fontSize: 10.4,
    startPct: 2.0,
    endPct: 18.0,
    holdEndPct: 18.6,
    dur: "14s",
    maxClipW: 360,
    showCursor: true,
    cursorYOff: -4.4,
  });
  mDefs.push(subTyper.clipDef);
  mCss.push(subTyper.css);

  const langRows = langs
    .map((l, i) => {
      const y = 90 + i * 31;
      const fillW = Math.max(4, (l.pct / 100) * barW).toFixed(1);
      const st = 10.0 + i * 5.0;
      const en = st + 14.0;
      mCss.push(`
    @keyframes barGrow${i} {
      0%, ${st.toFixed(2)}% { width: 0px; animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1); }
      ${en.toFixed(2)}%, 95% { width: ${fillW}px; }
      99%, 100% { width: 0px; }
    }
    .bar-grow-${i} { animation: barGrow${i} 14s linear infinite; }`);
      return `
      <g>
        <circle cx="${barX + 3.5}" cy="${y}" r="2.7" fill="${l.color}"/>
        <text x="${barX + 14}" y="${y + 0.5}" class="mono-it" font-size="10.8" font-style="italic" fill="${i === 0 ? ACCENT_TEXT : C.inkSoft}" dominant-baseline="middle">${esc(l.name)}</text>
        <text x="${barX + barW}" y="${y + 0.5}" class="mono-it" font-size="10.3" font-style="italic" fill="${i === 0 ? ACCENT_TEXT : C.secondary}" text-anchor="end" dominant-baseline="middle">${l.pct.toFixed(1)}%</text>
        <rect x="${barX}" y="${y + 11}" width="${barW}" height="4" rx="2" fill="#17171c"/>
        <rect class="bar-grow-${i}" x="${barX}" y="${y + 11}" width="${fillW}" height="4" rx="2" fill="${l.color}"/>
      </g>`;
    })
    .join("");

  const styles = `
    .mono-it { font-family: ${MONO}; font-style: italic; }
    @keyframes smFade { 0%, 95% { opacity: 1; } 99%, 100% { opacity: 0; } }
    .sm-fade { animation: smFade 14s ease-in-out infinite; }
    ${mCss.join("")}
  `;

  const body = `${windowFrame(H, "~ / telemetry", "04 / SIGNAL")}

  <!-- Left column: GitHub snapshot + V(t) curve -->
  <text x="34" y="50" class="mono" font-size="9" letter-spacing="1.4" fill="${C.faint}" dominant-baseline="middle">SNAPSHOT</text>
  <text x="358" y="50" class="mono" font-size="8.2" letter-spacing="0.9" fill="${C.faint}" text-anchor="end" dominant-baseline="middle">${esc(data.syncedLabel)}</text>
  ${metricRows}

  <line x1="34" y1="154" x2="358" y2="154" stroke="${C.border}" stroke-width="0.7" stroke-opacity="0.8"/>
  <text x="34" y="167" class="mono-it" font-size="8.6" font-style="italic" letter-spacing="0.9" fill="${C.muted}" dominant-baseline="middle">WORK ACTIVITY · 14D</text>
  <text x="358" y="167" class="mono-it" font-size="8.4" font-style="italic" letter-spacing="0.6" fill="${ACCENT_TEXT}" text-anchor="end" dominant-baseline="middle">${total14} ${total14 === 1 ? "CONTRIBUTION" : "CONTRIBUTIONS"}</text>

  <!-- Subtle horizontal gridlines + baseline -->
  <g stroke="${C.border}" stroke-width="0.6" stroke-dasharray="2 4" stroke-opacity="0.65">
    <line x1="34" y1="188" x2="358" y2="188"/>
    <line x1="34" y1="207" x2="358" y2="207"/>
  </g>
  <line x1="34" y1="${baseY}" x2="358" y2="${baseY}" stroke="${C.borderStrong}" stroke-width="0.7" stroke-opacity="0.75"/>

  <!-- Live daily contribution bars (higher on work days, flat stub on idle days) -->
  ${activityBars}

  <text x="34" y="241" class="mono-it" font-size="8.1" font-style="italic" letter-spacing="0.7" fill="${C.faint}" dominant-baseline="middle">${firstLabel}</text>
  <text x="196" y="241" class="mono-it" font-size="8.1" font-style="italic" letter-spacing="0.7" fill="${C.faint}" text-anchor="middle" dominant-baseline="middle">${midLabel}</text>
  <text x="358" y="241" class="mono-it" font-size="8.1" font-style="italic" letter-spacing="0.7" fill="${ACCENT_TEXT}" text-anchor="end" dominant-baseline="middle">TODAY</text>

  <!-- Vertical divider -->
  <line x1="389" y1="50" x2="389" y2="${H - 22}" stroke="${C.border}" stroke-width="1"/>

  <!-- Right column: Language distribution -->
  <text x="${barX}" y="50" class="mono" font-size="9" letter-spacing="1.4" fill="${C.faint}" dominant-baseline="middle">LANGUAGE DISTRIBUTION</text>
  <text x="${barX + barW}" y="50" class="mono" font-size="9" letter-spacing="0.8" fill="${C.faint}" text-anchor="end" dominant-baseline="middle">${data.totalBytes.toLocaleString("en-US")} B</text>
  <g class="sm-fade">
    <text x="${barX}" y="66" class="mono-it" font-size="10.4" font-style="italic" fill="${C.muted}" dominant-baseline="middle" clip-path="url(#${subTyper.clipId})">${esc("Byte-weighted across public repositories")}</text>
    ${subTyper.curEl}
  </g>
  ${langRows}
`;

  return wrapSvg(H, defs + mDefs.join(""), styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// 6. FOOTER.SVG — Calm minimalist signoff card + Cascadia Mono Italic typing
// ---------------------------------------------------------------------------
function buildFooter(data) {
  const H = 132;
  const signoff = "logout · thanks for stopping by — Arpit Desai";
  const ftTyper = makeTyper({
    id: "ftLine",
    x: 16,
    y: 0,
    text: signoff,
    fontSize: 11.6,
    startPct: 2.0,
    endPct: 24.0,
    holdEndPct: 95.0,
    dur: "14s",
    maxClipW: 520,
    showCursor: true,
    blinkAfter: true,
    cursorYOff: -5.0,
  });

  const styles = `
    .mono-it { font-family: ${MONO}; font-style: italic; }
    @keyframes ftFade { 0%, 95% { opacity: 1; } 99%, 100% { opacity: 0; } }
    .ft-fade { animation: ftFade 14s ease-in-out infinite; }
    ${ftTyper.css}
  `;

  // Crisp 1.4px stroke icons matching terminal aesthetic
  const ghIcon = `<svg x="0" y="-6.5" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="${C.secondary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>`;
  const liIcon = `<svg x="0" y="-6.5" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="${C.secondary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>`;
  const mailIcon = `<svg x="0" y="-6.5" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="${C.secondary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`;

  const body = `${windowFrame(H, "~ / signoff", "05 / EOF")}

  <g transform="translate(34, 66)" class="mono-it" font-size="11.6" dominant-baseline="middle">
    <text x="0" y="0" fill="${C.accent}" font-style="normal" font-size="12">$</text>
    <g class="ft-fade">
      <text x="16" y="0" fill="${C.secondary}" font-style="italic" clip-path="url(#${ftTyper.clipId})">${richText(signoff, [["logout", C.ink], ["Arpit Desai", ACCENT_TEXT]])}</text>
      ${ftTyper.curEl}
    </g>
  </g>

  <g transform="translate(34, 99)" class="mono-it" font-size="10.6" font-style="italic" dominant-baseline="middle">
    <g transform="translate(0, 0)">
      ${ghIcon}
      <text x="20" y="0.5" fill="${C.inkSoft}">github.com/desaiarpit13</text>
    </g>
    <g transform="translate(264, 0)">
      ${liIcon}
      <text x="20" y="0.5" fill="${C.inkSoft}">linkedin.com/in/desaiarpit13</text>
    </g>
    <g transform="translate(560, 0)">
      ${mailIcon}
      <text x="20" y="0.5" fill="${C.inkSoft}">desaiarpit13@gmail.com</text>
    </g>
  </g>

  <text x="${W - 22}" y="${H - 14}" class="mono-it" font-size="8.8" font-style="italic" letter-spacing="1.0" fill="${C.faint}" text-anchor="end">BLR · ${data.year}</text>
`;

  return wrapSvg(H, ftTyper.clipDef, styles, body, { respectReducedMotion: false });
}

// ---------------------------------------------------------------------------
// Emit all assets (live GitHub API when --live or GITHUB_TOKEN is set)
// ---------------------------------------------------------------------------
async function main() {
  let data = FALLBACK_DATA;
  if (IS_LIVE) {
    try {
      data = await fetchLiveData();
      console.log(
        `live sync OK: ${data.repoCount} repos, ${data.totalStars} stars, ${data.totalBytes.toLocaleString("en-US")} B, ${data.syncedLabel}`
      );
    } catch (err) {
      if (process.env.STRICT_LIVE === "1") {
        console.error("live sync failed (STRICT_LIVE=1):", err.message);
        process.exit(1);
      }
      console.warn("live sync failed, using fallback snapshot:", err.message);
    }
  } else {
    const ist = getIstNow();
    data = { ...FALLBACK_DATA, istMinutes: ist.minutes, year: ist.year };
  }

  const files = {
    "header.svg": buildHeader(data),
    "about.svg": buildAbout(),
    "projects.svg": buildProjects(data),
    "stack.svg": buildStack(),
    "stats.svg": buildStats(data),
    "footer.svg": buildFooter(data),
  };

  for (const [name, content] of Object.entries(files)) {
    const dest = join(OUT_DIR, name);
    writeFileSync(dest, content, "utf8");
    console.log(`wrote assets/${name} (${Buffer.byteLength(content, "utf8")} bytes)`);
  }
}

await main();
