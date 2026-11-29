import { el } from "./dom.ts";

const LONDON_ART = `
<svg viewBox="0 0 160 120" aria-hidden="true" class="city-art">
  <defs>
    <linearGradient id="city-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2e8bff"/>
      <stop offset="1" stop-color="#9ed8ff"/>
    </linearGradient>
  </defs>
  <rect width="160" height="120" fill="url(#city-sky)"/>
  <g fill="#ffffff">
    <ellipse cx="34" cy="26" rx="18" ry="7"/><ellipse cx="46" cy="22" rx="12" ry="8"/>
    <ellipse cx="128" cy="34" rx="16" ry="6"/><ellipse cx="138" cy="30" rx="10" ry="6"/>
  </g>
  <circle cx="122" cy="74" r="26" fill="none" stroke="#f4f1ea" stroke-width="3"/>
  <g stroke="#f4f1ea" stroke-width="1.5">
    <line x1="122" y1="48" x2="122" y2="100"/><line x1="96" y1="74" x2="148" y2="74"/>
    <line x1="104" y1="56" x2="140" y2="92"/><line x1="140" y1="56" x2="104" y2="92"/>
  </g>
  <g stroke="#1b1b1f" stroke-width="2" stroke-linejoin="round">
    <path d="M10 104V80h14v-8h10v8h12v24z" fill="#d9b77e"/>
    <path d="M60 104V40h20v64z" fill="#f1ddb0"/>
    <path d="M56 40h28l-4-8H60z" fill="#d9b77e"/>
    <path d="M62 32l8-22 8 22z" fill="#5a6b7d"/>
    <circle cx="70" cy="52" r="7" fill="#ffffff"/>
    <path d="M86 104V84h10v20z" fill="#e2231a"/>
  </g>
  <path d="M70 52v-4.5M70 52l3 2" stroke="#1b1b1f" stroke-width="1.6" stroke-linecap="round"/>
  <rect y="104" width="160" height="16" fill="#3fa9f5"/>
  <path d="M0 108h160" stroke="#9ed8ff" stroke-width="2" stroke-dasharray="10 8"/>
</svg>`;

export interface CityLabel {
  kicker: string;
  name: string;
}

const PUBLIC_WORLD: CityLabel = { kicker: "World", name: "London" };

export function cityCard(label: CityLabel = PUBLIC_WORLD): HTMLElement {
  const art = el("div", { class: "city-card-art" });
  art.innerHTML = LONDON_ART;
  return el(
    "section",
    { class: "city-card", "aria-label": `${label.kicker}: ${label.name}` },
    art,
    el(
      "div",
      { class: "city-card-text" },
      el("span", { class: "city-card-kicker" }, label.kicker),
      el("span", { class: "city-card-name ink" }, label.name),
    ),
  );
}
