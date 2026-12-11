import {
  CLOTHING_COLORS,
  HAIR_COLORS,
  PAINT_FINISHES,
  SKIN_TONES,
  type PaintFinish,
} from "@taxiworld/shared";
import { CLIP_NAMES, type ClipName } from "../../render/crowdMotion.ts";
import { speciesClips, type AnimalClipName } from "../../render/fauna/animalClips.ts";
import { isTyping } from "../devPanel.ts";
import {
  CATALOG_BY_ID,
  MODEL_CATEGORIES,
  MODEL_CATALOG,
  USED_GLB_FILES,
  buildViewerSearch,
  filterCatalog,
  parseViewerParams,
  type ModelCategory,
  type ModelEntry,
} from "./catalog.ts";
import "./modelViewer.css";
import {
  PreviewStage,
  type LightingPreset,
  type ModelMetrics,
  type ViewPreset,
  type ViewerModelState,
} from "./previewStage.ts";

interface ModelViewerHandle {
  ready: boolean;
  currentId: string;
  count: number;
  glbCount: number;
  error?: string;
  select: (id: string) => Promise<void>;
  stats: () => {
    metrics: ModelMetrics | undefined;
    render: { calls: number; triangles: number };
  };
}

declare global {
  interface Window {
    __modelViewer?: ModelViewerHandle;
  }
}

const CAB_PAINTS: readonly { label: string; value: string | null; hex: string }[] = [
  { label: "Stock", value: null, hex: "#94a3b8" },
  { label: "London Black", value: "#1b1b1f", hex: "#1b1b1f" },
  { label: "Cab Gold", value: "#ffc42e", hex: "#ffc42e" },
  { label: "Flame Red", value: "#e11d48", hex: "#e11d48" },
  { label: "Royal Blue", value: "#2563eb", hex: "#2563eb" },
  { label: "Emerald", value: "#10b981", hex: "#10b981" },
  { label: "Pearl White", value: "#f8fafc", hex: "#f8fafc" },
];

const TRAFFIC_COLORS = [
  "#2f6fe0",
  "#f2f2f2",
  "#19b5a5",
  "#8a4fd8",
  "#ff8a00",
  "#1b1b1f",
  "#ffffff",
] as const;
const ANIMAL_COATS = ["#ffffff", "#e8973a", "#2b2622", "#d9a74a", "#9a9aa2"] as const;

function defaultTrafficColor(variant: string): string {
  if (variant === "bus") return "#ffffff";
  if (variant === "blackcab") return "#1b1b1f";
  return TRAFFIC_COLORS[0];
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeButton(
  label: string,
  onClick: () => void,
  opts: { active?: boolean; accent?: boolean } = {},
): HTMLButtonElement {
  const btn = el("button", "mv-btn", label);
  btn.type = "button";
  if (opts.active) btn.classList.add("is-active");
  if (opts.accent) btn.classList.add("is-accent");
  btn.addEventListener("click", onClick);
  return btn;
}

function makeSelect(
  options: readonly { value: string; label: string }[],
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const select = el("select", "mv-select");
  for (const opt of options) {
    const o = el("option", undefined, opt.label);
    o.value = opt.value;
    if (opt.value === value) o.selected = true;
    select.appendChild(o);
  }
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function makeCheckbox(
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
): HTMLLabelElement {
  const wrap = el("label", "mv-check-label");
  const input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  wrap.append(input, document.createTextNode(label));
  return wrap;
}

function makeSwatches(
  colors: readonly { label: string; hex: string; active: boolean }[],
  onSelect: (index: number) => void,
): HTMLDivElement {
  const row = el("div", "mv-swatches");
  colors.forEach((c, idx) => {
    const btn = el("button", c.active ? "mv-swatch is-active" : "mv-swatch");
    btn.type = "button";
    btn.title = c.label;
    btn.style.background = c.hex;
    btn.addEventListener("click", () => onSelect(idx));
    row.appendChild(btn);
  });
  return row;
}

function start(): void {
  const initial = parseViewerParams(window.location.search);
  let selectedId = initial.modelId ?? MODEL_CATALOG[0]!.id;
  let activeCategory: ModelCategory | "all" = initial.category;
  let searchQuery = "";
  let showFarLod = initial.showFarLod;

  let showGrid = true;
  let showAxes = false;
  let showBBox = false;
  let wireframe = false;
  let turntable = false;

  const modelState: ViewerModelState = {
    raw: initial.raw,
    cab: {
      kitPreset: "stock",
      braking: false,
      reversing: false,
      paint: null,
      finish: "gloss",
      showDriver: true,
    },
    traffic: {
      color: TRAFFIC_COLORS[0],
      braking: false,
    },
    animal: {
      clip: "idle",
      playing: true,
      coat: ANIMAL_COATS[0],
    },
    trim: {
      neonGlow: true,
    },
    chaosOrb: {
      live: true,
    },
    crowd: {
      mountOnBody: true,
      clip: "idle_a",
      playing: true,
      lookSeed: 1,
    },
    persona: {
      mountOnBody: true,
      clip: "idle_a",
      playing: true,
      skin: 2,
      hairColor: 1,
      topColor: 5,
      bottomColor: 4,
    },
  };

  let lastMetrics: ModelMetrics | undefined;

  // Build layout
  const app = el("div", "mv-app");
  const topbar = el("header", "mv-topbar");
  const sidebar = el("aside", "mv-sidebar");
  const viewport = el("main", "mv-viewport");
  const inspector = el("aside", "mv-inspector");

  const canvas = el("canvas", "mv-canvas");
  const statusPill = el("div", "mv-status-pill");
  statusPill.hidden = true;
  const camBar = el("div", "mv-cam-bar");
  viewport.append(canvas, statusPill, camBar);

  app.append(topbar, sidebar, viewport, inspector);
  document.body.replaceChildren(app);

  const stage = new PreviewStage(canvas);

  const handle: ModelViewerHandle = {
    ready: false,
    currentId: selectedId,
    count: MODEL_CATALOG.length,
    glbCount: USED_GLB_FILES.size,
    select: (id) => selectModel(id),
    stats: () => ({ metrics: lastMetrics, render: stage.getRenderInfo() }),
  };
  window.__modelViewer = handle;

  // Topbar
  const brand = el("span", "mv-brand", "3D MODEL PREVIEWER");
  const backLink = el("a", "mv-nav-link", "← /dev/");
  backLink.href = "/dev/";
  const countPill = el(
    "span",
    "mv-count-pill",
    `${MODEL_CATALOG.length} assets · ${USED_GLB_FILES.size} GLBs`,
  );

  const gridBtn = makeButton(
    "Grid [G]",
    () => {
      showGrid = !showGrid;
      stage.setGrid(showGrid);
      gridBtn.classList.toggle("is-active", showGrid);
    },
    { active: showGrid },
  );
  const axesBtn = makeButton("Axes", () => {
    showAxes = !showAxes;
    stage.setAxes(showAxes);
    axesBtn.classList.toggle("is-active", showAxes);
  });
  const bboxBtn = makeButton("BBox", () => {
    showBBox = !showBBox;
    stage.setBBox(showBBox);
    bboxBtn.classList.toggle("is-active", showBBox);
  });
  const wireBtn = makeButton("Wire [W]", () => {
    wireframe = !wireframe;
    stage.setWireframe(wireframe);
    wireBtn.classList.toggle("is-active", wireframe);
  });
  const turnBtn = makeButton("Turntable", () => {
    turntable = !turntable;
    stage.setTurntable(turntable);
    turnBtn.classList.toggle("is-active", turntable);
  });

  const lightBtns: Record<LightingPreset, HTMLButtonElement> = {
    studio: makeButton("Studio", () => setLight("studio"), { active: true }),
    golden: makeButton("Golden", () => setLight("golden")),
    night: makeButton("Night", () => setLight("night")),
  };
  function setLight(next: LightingPreset): void {
    stage.setLighting(next);
    (Object.keys(lightBtns) as LightingPreset[]).forEach((k) => {
      lightBtns[k].classList.toggle("is-active", k === next);
    });
  }

  topbar.append(
    brand,
    backLink,
    countPill,
    el("div", "mv-sep"),
    gridBtn,
    axesBtn,
    bboxBtn,
    wireBtn,
    turnBtn,
    el("div", "mv-sep"),
    lightBtns.studio,
    lightBtns.golden,
    lightBtns.night,
    el("div", "mv-spacer"),
  );

  // Camera presets bar
  const camPresets: readonly [ViewPreset, string][] = [
    ["threeQuarter", "3/4"],
    ["front", "Front"],
    ["side", "Side"],
    ["rear", "Rear"],
    ["top", "Top"],
    ["low", "Low"],
  ];
  for (const [preset, label] of camPresets) {
    camBar.appendChild(makeButton(label, () => stage.setViewPreset(preset)));
  }
  camBar.appendChild(makeButton("Fit [F]", () => stage.fitCamera(), { accent: true }));

  // Sidebar
  const sideHead = el("div", "mv-sidebar-head");
  const searchRow = el("div", "mv-search-row");
  const searchInput = el("input", "mv-input");
  searchInput.type = "search";
  searchInput.placeholder = "Search models, GLBs, tags… [/]";
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderList();
  });
  searchRow.appendChild(searchInput);

  const checkRow = el("div", "mv-check-row");
  const showingCount = el("span");
  const farCheck = makeCheckbox("Far LODs", showFarLod, (checked) => {
    showFarLod = checked;
    syncUrl();
    renderList();
  });
  checkRow.append(showingCount, farCheck);

  const catsWrap = el("div", "mv-cats");
  const catButtons = new Map<ModelCategory | "all", HTMLButtonElement>();
  const addCatBtn = (id: ModelCategory | "all", label: string, count: number) => {
    const btn = el("button", "mv-cat-btn", `${label} (${count})`);
    btn.type = "button";
    btn.addEventListener("click", () => {
      activeCategory = id;
      syncUrl();
      renderCategories();
      renderList();
    });
    catButtons.set(id, btn);
    catsWrap.appendChild(btn);
  };
  addCatBtn("all", "All", MODEL_CATALOG.length);
  for (const cat of MODEL_CATEGORIES) {
    const count = MODEL_CATALOG.filter((e) => e.category === cat.id).length;
    addCatBtn(cat.id, cat.label, count);
  }

  sideHead.append(searchRow, checkRow, catsWrap);
  const listEl = el("div", "mv-list");
  sidebar.append(sideHead, listEl);

  function renderCategories(): void {
    for (const [id, btn] of catButtons) {
      btn.classList.toggle("is-active", id === activeCategory);
    }
  }

  function currentFiltered(): ModelEntry[] {
    return filterCatalog(MODEL_CATALOG, {
      query: searchQuery,
      category: activeCategory,
      showFarLod,
    });
  }

  function renderList(): void {
    const items = currentFiltered();
    showingCount.textContent = `${items.length} shown`;
    listEl.replaceChildren();
    if (items.length === 0) {
      listEl.appendChild(el("div", "mv-empty", "No matching models."));
      return;
    }
    for (const entry of items) {
      const btn = el("button", entry.id === selectedId ? "mv-item is-selected" : "mv-item");
      btn.type = "button";
      btn.dataset.id = entry.id;

      const top = el("div", "mv-item-top");
      top.append(
        el("span", "mv-item-label", entry.label),
        el("span", "mv-item-cat", entry.category),
      );
      const subText = entry.node ? `${entry.glb}.glb #${entry.node}` : `${entry.glb}.glb`;
      btn.append(top, el("div", "mv-item-sub", subText));

      btn.addEventListener("click", () => {
        void selectModel(entry.id);
      });
      listEl.appendChild(btn);
    }
    const selectedBtn = listEl.querySelector<HTMLElement>(".mv-item.is-selected");
    selectedBtn?.scrollIntoView({ block: "nearest" });
  }

  function syncUrl(): void {
    const next = buildViewerSearch({
      modelId: selectedId,
      category: activeCategory,
      raw: modelState.raw,
      showFarLod,
    });
    history.replaceState(null, "", `${window.location.pathname}${next}`);
  }

  function setStatus(text: string | null, isError = false): void {
    if (!text) {
      statusPill.hidden = true;
      statusPill.classList.remove("is-error");
      return;
    }
    statusPill.hidden = false;
    statusPill.textContent = text;
    statusPill.classList.toggle("is-error", isError);
  }

  function applyStateChange(needsReload = false): void {
    syncUrl();
    const entry = CATALOG_BY_ID.get(selectedId);
    if (!entry) return;
    if (needsReload || stage.updateLiveState(modelState)) {
      void loadSelected(entry);
    } else {
      renderInspector(entry);
    }
  }

  function renderInspector(entry: ModelEntry): void {
    inspector.replaceChildren();

    // Header section
    const headSec = el("div", "mv-section");
    headSec.appendChild(el("h2", "mv-title", entry.label));
    const meta = el("div", "mv-meta-row");
    const glbText = entry.node
      ? `models/${entry.glb}.glb#${entry.node}`
      : `models/${entry.glb}.glb`;
    meta.append(el("code", "mv-code", glbText), el("span", "mv-pipeline", entry.pipeline));
    headSec.appendChild(meta);

    // Mode toggle (Game Shaded vs Raw GLB)
    const seg = el("div", "mv-seg");
    seg.append(
      makeButton(
        "Game Shaded",
        () => {
          if (!modelState.raw) return;
          modelState.raw = false;
          applyStateChange(true);
        },
        { active: !modelState.raw },
      ),
      makeButton(
        "Raw GLB",
        () => {
          if (modelState.raw) return;
          modelState.raw = true;
          applyStateChange(true);
        },
        { active: modelState.raw },
      ),
    );
    headSec.appendChild(seg);
    inspector.appendChild(headSec);

    // Geometry Metrics
    const metricsSec = el("div", "mv-section");
    metricsSec.appendChild(el("div", "mv-sec-label", "Geometry & Bounds"));
    const grid = el("div", "mv-metrics");
    const addMetric = (k: string, v: string) => {
      const box = el("div", "mv-metric");
      box.append(el("div", "mv-metric-k", k), el("div", "mv-metric-v", v));
      grid.appendChild(box);
    };
    if (lastMetrics) {
      addMetric("Triangles", lastMetrics.triangles.toLocaleString("en-US"));
      addMetric("Vertices", lastMetrics.vertices.toLocaleString("en-US"));
      addMetric("Meshes", String(lastMetrics.meshCount));
      addMetric("Materials", String(lastMetrics.materialCount));
      addMetric(
        "W × H × D (m)",
        `${lastMetrics.width} × ${lastMetrics.height} × ${lastMetrics.depth}`,
      );
      addMetric("Y Span (m)", `${lastMetrics.minY} .. ${lastMetrics.maxY}`);
    } else {
      addMetric("Status", "Loading…");
    }
    metricsSec.appendChild(grid);
    inspector.appendChild(metricsSec);

    // Kind-specific controls (when in Game Shaded mode)
    if (!modelState.raw) {
      const ctrlSec = renderKindControls(entry);
      if (ctrlSec) inspector.appendChild(ctrlSec);
    }

    // Nodes & Materials
    if (lastMetrics) {
      const infoSec = el("div", "mv-section");
      const details = el("details", "mv-details");
      details.open = true;
      details.appendChild(
        el(
          "summary",
          undefined,
          `GLB Nodes (${lastMetrics.nodes.length}) & Materials (${lastMetrics.materials.length})`,
        ),
      );
      if (lastMetrics.nodes.length > 0) {
        details.appendChild(el("div", "mv-sec-label", "Nodes"));
        const nList = el("div", "mv-tag-list");
        for (const n of lastMetrics.nodes) nList.appendChild(el("span", "mv-tag", n));
        details.appendChild(nList);
      }
      if (lastMetrics.materials.length > 0) {
        const mLabel = el("div", "mv-sec-label", "Authored Materials");
        mLabel.style.marginTop = "8px";
        details.appendChild(mLabel);
        const mList = el("div", "mv-tag-list");
        for (const m of lastMetrics.materials) mList.appendChild(el("span", "mv-tag", m));
        details.appendChild(mList);
      }
      infoSec.appendChild(details);
      inspector.appendChild(infoSec);
    }

    // Shortcuts footer
    const helpSec = el("div", "mv-section");
    helpSec.append(
      el("div", "mv-sec-label", "Shortcuts"),
      el(
        "div",
        "mv-shortcuts",
        "↑/↓ or J/K: Prev/Next · /: Search · F/R: Fit · W: Wire · G: Grid · Space: Play/Spin",
      ),
    );
    inspector.appendChild(helpSec);
  }

  function renderKindControls(entry: ModelEntry): HTMLElement | undefined {
    const sec = el("div", "mv-section");
    const group = el("div", "mv-ctrl-group");

    switch (entry.kind) {
      case "cab": {
        sec.appendChild(el("div", "mv-sec-label", "Cab Controls"));
        const kitSeg = el("div", "mv-seg");
        kitSeg.append(
          makeButton(
            "Stock Kit",
            () => {
              modelState.cab.kitPreset = "stock";
              applyStateChange(true);
            },
            { active: modelState.cab.kitPreset === "stock" },
          ),
          makeButton(
            "Max Kit",
            () => {
              modelState.cab.kitPreset = "max";
              applyStateChange(true);
            },
            { active: modelState.cab.kitPreset === "max" },
          ),
        );

        const actionRow = el("div", "mv-field-row");
        actionRow.append(
          makeButton("Swing Door", () => stage.triggerAction("swingDoor"), { accent: true }),
          makeCheckbox("Driver", modelState.cab.showDriver, (v) => {
            modelState.cab.showDriver = v;
            applyStateChange(true);
          }),
        );

        const lightRow = el("div", "mv-field-row");
        lightRow.append(
          makeCheckbox("Brake Lights", modelState.cab.braking, (v) => {
            modelState.cab.braking = v;
            applyStateChange(false);
          }),
          makeCheckbox("Reverse", modelState.cab.reversing, (v) => {
            modelState.cab.reversing = v;
            applyStateChange(false);
          }),
        );

        const paintField = el("div", "mv-field");
        paintField.append(
          el("span", "mv-metric-k", "Paint"),
          makeSwatches(
            CAB_PAINTS.map((p) => ({
              label: p.label,
              hex: p.hex,
              active: modelState.cab.paint === p.value,
            })),
            (idx) => {
              modelState.cab.paint = CAB_PAINTS[idx]!.value;
              applyStateChange(true);
            },
          ),
        );

        const finishField = el("div", "mv-field");
        finishField.append(
          el("span", "mv-metric-k", "Finish"),
          makeSelect(
            PAINT_FINISHES.map((f) => ({ value: f, label: f })),
            modelState.cab.finish,
            (val) => {
              modelState.cab.finish = val as PaintFinish;
              applyStateChange(true);
            },
          ),
        );

        group.append(kitSeg, actionRow, lightRow, paintField, finishField);
        sec.appendChild(group);
        return sec;
      }

      case "traffic": {
        sec.appendChild(el("div", "mv-sec-label", "Traffic Controls"));
        const colorField = el("div", "mv-field");
        colorField.append(
          el("span", "mv-metric-k", "Body Tint"),
          makeSwatches(
            TRAFFIC_COLORS.map((hex) => ({
              label: hex,
              hex,
              active: modelState.traffic.color === hex,
            })),
            (idx) => {
              modelState.traffic.color = TRAFFIC_COLORS[idx]!;
              applyStateChange(false);
            },
          ),
        );
        group.append(
          colorField,
          makeCheckbox("Brake Lights", modelState.traffic.braking, (v) => {
            modelState.traffic.braking = v;
            applyStateChange(false);
          }),
        );
        sec.appendChild(group);
        return sec;
      }

      case "animal": {
        sec.appendChild(el("div", "mv-sec-label", "Animal Animation"));
        const clips = speciesClips(entry.species);
        if (!clips.includes(modelState.animal.clip)) {
          modelState.animal.clip = clips[0] ?? "idle";
        }
        const row = el("div", "mv-field-row");
        row.append(
          makeSelect(
            clips.map((c) => ({ value: c, label: c })),
            modelState.animal.clip,
            (val) => {
              modelState.animal.clip = val as AnimalClipName;
              applyStateChange(false);
            },
          ),
          makeButton(modelState.animal.playing ? "Pause" : "Play", () => {
            modelState.animal.playing = !modelState.animal.playing;
            applyStateChange(false);
          }),
        );
        const coatField = el("div", "mv-field");
        coatField.append(
          el("span", "mv-metric-k", "Coat Tint"),
          makeSwatches(
            ANIMAL_COATS.map((hex) => ({
              label: hex,
              hex,
              active: modelState.animal.coat === hex,
            })),
            (idx) => {
              modelState.animal.coat = ANIMAL_COATS[idx]!;
              applyStateChange(false);
            },
          ),
        );
        group.append(row, coatField);
        sec.appendChild(group);
        return sec;
      }

      case "trim": {
        if (!entry.isShop) return undefined;
        sec.appendChild(el("div", "mv-sec-label", "Shopfront Controls"));
        group.appendChild(
          makeCheckbox("Night Neon Glow", modelState.trim.neonGlow, (v) => {
            modelState.trim.neonGlow = v;
            applyStateChange(false);
          }),
        );
        sec.appendChild(group);
        return sec;
      }

      case "chaosOrb": {
        sec.appendChild(el("div", "mv-sec-label", "Chaos Orb State"));
        const seg = el("div", "mv-seg");
        seg.append(
          makeButton(
            "Live",
            () => {
              modelState.chaosOrb.live = true;
              applyStateChange(false);
            },
            { active: modelState.chaosOrb.live },
          ),
          makeButton(
            "Telegraph",
            () => {
              modelState.chaosOrb.live = false;
              applyStateChange(false);
            },
            { active: !modelState.chaosOrb.live },
          ),
        );
        group.appendChild(seg);
        sec.appendChild(group);
        return sec;
      }

      case "speedCamera": {
        sec.appendChild(el("div", "mv-sec-label", "GATSO Flash"));
        group.appendChild(
          makeButton("Trigger Flash", () => stage.triggerAction("triggerFlash"), { accent: true }),
        );
        sec.appendChild(group);
        return sec;
      }

      case "crowd": {
        sec.appendChild(el("div", "mv-sec-label", "Crowd VAT Controls"));
        const row = el("div", "mv-field-row");
        row.append(
          makeSelect(
            CLIP_NAMES.map((c) => ({ value: c, label: c })),
            modelState.crowd.clip,
            (val) => {
              modelState.crowd.clip = val as ClipName;
              applyStateChange(false);
            },
          ),
          makeButton(modelState.crowd.playing ? "Pause" : "Play", () => {
            modelState.crowd.playing = !modelState.crowd.playing;
            applyStateChange(false);
          }),
        );
        const opts = el("div", "mv-field-row");
        opts.append(
          makeCheckbox("Mount on Body", modelState.crowd.mountOnBody, (v) => {
            modelState.crowd.mountOnBody = v;
            applyStateChange(true);
          }),
          makeButton("Random Outfit", () => {
            modelState.crowd.lookSeed = (modelState.crowd.lookSeed + 17) % 10000;
            applyStateChange(false);
          }),
        );
        group.append(row, opts);
        sec.appendChild(group);
        return sec;
      }

      case "personaBody":
      case "personaItem": {
        sec.appendChild(el("div", "mv-sec-label", "Persona Kit Controls"));
        const row = el("div", "mv-field-row");
        row.append(
          makeSelect(
            CLIP_NAMES.map((c) => ({ value: c, label: c })),
            modelState.persona.clip,
            (val) => {
              modelState.persona.clip = val as ClipName;
              applyStateChange(true);
            },
          ),
          makeButton(modelState.persona.playing ? "Pause" : "Play", () => {
            modelState.persona.playing = !modelState.persona.playing;
            applyStateChange(false);
          }),
        );
        group.appendChild(row);

        if (entry.kind === "personaItem") {
          group.appendChild(
            makeCheckbox("Mount on Body", modelState.persona.mountOnBody, (v) => {
              modelState.persona.mountOnBody = v;
              applyStateChange(true);
            }),
          );
        }

        const skinField = el("div", "mv-field");
        skinField.append(
          el("span", "mv-metric-k", "Skin Tone"),
          makeSwatches(
            SKIN_TONES.map((hex, i) => ({
              label: `Skin ${i + 1}`,
              hex,
              active: modelState.persona.skin === i,
            })),
            (idx) => {
              modelState.persona.skin = idx;
              applyStateChange(true);
            },
          ),
        );

        const hairField = el("div", "mv-field");
        hairField.append(
          el("span", "mv-metric-k", "Hair / Beard Color"),
          makeSwatches(
            HAIR_COLORS.map((hex, i) => ({
              label: `Hair ${i + 1}`,
              hex,
              active: modelState.persona.hairColor === i,
            })),
            (idx) => {
              modelState.persona.hairColor = idx;
              applyStateChange(true);
            },
          ),
        );

        const topField = el("div", "mv-field");
        topField.append(
          el("span", "mv-metric-k", "Top / Item Tint"),
          makeSwatches(
            CLOTHING_COLORS.map((hex, i) => ({
              label: `Color ${i + 1}`,
              hex,
              active: modelState.persona.topColor === i,
            })),
            (idx) => {
              modelState.persona.topColor = idx;
              applyStateChange(true);
            },
          ),
        );

        const bottomField = el("div", "mv-field");
        bottomField.append(
          el("span", "mv-metric-k", "Bottom Tint"),
          makeSwatches(
            CLOTHING_COLORS.map((hex, i) => ({
              label: `Color ${i + 1}`,
              hex,
              active: modelState.persona.bottomColor === i,
            })),
            (idx) => {
              modelState.persona.bottomColor = idx;
              applyStateChange(true);
            },
          ),
        );

        group.append(skinField, hairField, topField, bottomField);
        sec.appendChild(group);
        return sec;
      }

      default:
        return undefined;
    }
  }

  async function loadSelected(entry: ModelEntry): Promise<void> {
    handle.ready = false;
    handle.error = undefined;
    setStatus(`Loading ${entry.label}…`);
    renderInspector(entry);

    try {
      const metrics = await stage.load(entry, modelState);
      lastMetrics = metrics;
      handle.ready = true;
      setStatus(null);
      renderInspector(entry);
    } catch (err) {
      if (err instanceof Error && err.message === "superseded") return;
      const msg = err instanceof Error ? err.message : String(err);
      handle.error = msg;
      setStatus(`Failed: ${msg}`, true);
    }
  }

  async function selectModel(id: string): Promise<void> {
    const entry = CATALOG_BY_ID.get(id);
    if (!entry) return;
    selectedId = entry.id;
    handle.currentId = selectedId;
    if (entry.kind === "traffic") {
      modelState.traffic.color = defaultTrafficColor(entry.variant);
    }
    if (entry.lod === "far" && !showFarLod) {
      showFarLod = true;
      const input = farCheck.querySelector("input");
      if (input) input.checked = true;
    }
    syncUrl();
    renderList();
    await loadSelected(entry);
  }

  // Keyboard shortcuts
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.activeElement === searchInput) {
      searchInput.blur();
      return;
    }
    if (isTyping(event.target)) return;

    if (event.key === "/") {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }

    const lower = event.key.toLowerCase();
    if (event.key === "ArrowDown" || lower === "j") {
      event.preventDefault();
      const items = currentFiltered();
      if (items.length === 0) return;
      const idx = items.findIndex((i) => i.id === selectedId);
      const next = items[(idx + 1) % items.length]!;
      void selectModel(next.id);
    } else if (event.key === "ArrowUp" || lower === "k") {
      event.preventDefault();
      const items = currentFiltered();
      if (items.length === 0) return;
      const idx = items.findIndex((i) => i.id === selectedId);
      const prev = items[(idx <= 0 ? items.length : idx) - 1]!;
      void selectModel(prev.id);
    } else if (lower === "f" || lower === "r") {
      event.preventDefault();
      stage.fitCamera();
    } else if (lower === "w") {
      event.preventDefault();
      wireBtn.click();
    } else if (lower === "g") {
      event.preventDefault();
      gridBtn.click();
    } else if (event.code === "Space") {
      event.preventDefault();
      const entry = CATALOG_BY_ID.get(selectedId);
      if (entry?.kind === "animal") {
        modelState.animal.playing = !modelState.animal.playing;
        applyStateChange(false);
      } else if (entry?.kind === "crowd") {
        modelState.crowd.playing = !modelState.crowd.playing;
        applyStateChange(false);
      } else if (entry?.kind === "personaBody" || entry?.kind === "personaItem") {
        modelState.persona.playing = !modelState.persona.playing;
        applyStateChange(false);
      } else {
        turnBtn.click();
      }
    }
  });

  // Initial render & load
  renderCategories();
  renderList();
  syncUrl();
  const firstEntry = CATALOG_BY_ID.get(selectedId) ?? MODEL_CATALOG[0]!;
  if (firstEntry.kind === "traffic") {
    modelState.traffic.color = defaultTrafficColor(firstEntry.variant);
  }
  void loadSelected(firstEntry);
}

start();
