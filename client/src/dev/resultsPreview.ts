import "../styles.css";
import { EMPTY_PROGRESS } from "@taxiworld/shared";
import { PHOTO_FILTER_IDS, type TrailerPresetId } from "../game/photoGrade.ts";
import { PHOTO_CAPTURE_HEIGHT, PHOTO_CAPTURE_WIDTH, type ShiftPhoto } from "../game/shiftPhotos.ts";
import type { QualityProfile } from "../render/quality.ts";
import { el } from "../ui/dom.ts";
import { resultsView, type ResultsCard, type ResultsExtras } from "../ui/resultsCard.ts";

function loadImageCanvas(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = PHOTO_CAPTURE_WIDTH;
    canvas.height = PHOTO_CAPTURE_HEIGHT;
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, PHOTO_CAPTURE_WIDTH, PHOTO_CAPTURE_HEIGHT);
      }
      resolve(canvas);
    };
    img.onerror = () => resolve(canvas);
    img.src = url;
  });
}

async function mount(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const scenario = params.get("scenario") ?? "podium";
  const openLightbox = params.get("lightbox") === "1";
  const cleanLightbox = params.get("clean") === "1";
  const rawFilter = params.get("filter") as TrailerPresetId | null;
  const initialFilter = rawFilter && PHOTO_FILTER_IDS.includes(rawFilter) ? rawFilter : undefined;
  const rawQuality = params.get("quality");
  const qualityName: QualityProfile["name"] | undefined =
    rawQuality === "desktop" || rawQuality === "phone" || rawQuality === "low"
      ? rawQuality
      : undefined;

  const hudRoot = document.getElementById("hudRoot")!;
  const modalRoot = document.getElementById("modalRoot")!;
  const flightPill = document.getElementById("flightPill")!;

  if (scenario === "flyover") {
    hudRoot.classList.add("is-podium-flight");
    flightPill.hidden = false;
    modalRoot.hidden = true;
    return;
  }

  const [speedCanvas, postCanvas] = await Promise.all([
    loadImageCanvas("./assets/snap-speedcam.jpg"),
    loadImageCanvas("./assets/snap-postcard.jpg"),
  ]);

  const twoPhotos: ShiftPhoto[] = [
    {
      id: 1,
      kind: "speedcam",
      score: 94,
      headline: "CAUGHT! 94 MPH",
      subline: "WHITEHALL · PHOTO RADAR",
      badge: "94 MPH",
      stamp: "CAUGHT!",
      location: "WHITEHALL",
      mph: 94,
      cameraId: 4,
      driverName: "Mati",
      cabName: "London Cruiser",
      qualityName,
      canvas: speedCanvas,
    },
    {
      id: 2,
      kind: "postcard",
      score: 264,
      headline: "GREETINGS FROM BIG BEN!",
      subline: "SPEEDY DROP-OFF · +£64",
      badge: "SPEEDY!",
      stamp: "LONDON",
      location: "BIG BEN",
      earnedFormatted: "£64",
      driverName: "Mati",
      cabName: "London Cruiser",
      qualityName,
      canvas: postCanvas,
    },
  ];

  const basePodium: NonNullable<ResultsCard["podium"]> = [
    { net: 1, name: "Mati", money: 342.5, car: "cruiser", build: "", persona: "" },
    { net: 2, name: "Kev_LDN", money: 288, car: "hatch", build: "", persona: "" },
    { net: 3, name: "SohoDrift", money: 241, car: "pickup", build: "", persona: "" },
  ];

  let results: ResultsCard;
  let extras: ResultsExtras = {
    podiumBoost: async () => ({
      kind: "claimed",
      wallet: 225,
      shiftsLeft: 1,
      startItem: "juggernaut",
    }),
    challenges: Promise.resolve({
      daily: {
        period: "day",
        key: "2026-12-11",
        endsAt: "2026-12-12T00:00:00Z",
        goals: [
          {
            id: "a",
            text: "Deliver 5 fares",
            stat: "fares",
            target: 5,
            progress: 5,
            reward: 25,
            scope: "shift",
            done: true,
          },
          {
            id: "b",
            text: "Earn £250",
            stat: "money",
            target: 250,
            progress: 250,
            reward: 25,
            scope: "shift",
            done: true,
          },
        ],
      },
      weekly: {
        period: "week",
        key: "2026-W50",
        endsAt: "2026-12-14T00:00:00Z",
        goals: [],
      },
    }),
  };

  if (scenario === "nophotos") {
    results = {
      money: 342.5,
      fares: 7,
      poaches: 2,
      rank: 1,
      ranked: 10,
      grade: "A",
      payout: 45,
      walletEarned: 40,
      repEarned: 45,
      podium: basePodium,
      selfNet: 1,
      guest: false,
      photos: [],
      shop: { balance: 140, owned: new Set(), progress: { ...EMPTY_PROGRESS, rep: 120 } },
    };
  } else if (scenario === "solo") {
    extras = {};
    results = {
      money: 184,
      fares: 4,
      poaches: 0,
      rank: 1,
      ranked: 1,
      grade: "B",
      payout: 0,
      walletEarned: 0,
      guest: false,
      solo: { mode: "solo" },
      photos: [twoPhotos[0]!],
      shop: { balance: 140, owned: new Set(), progress: EMPTY_PROGRESS },
    };
  } else if (scenario === "hotshift") {
    results = {
      money: 390,
      fares: 8,
      poaches: 2,
      rank: 2,
      ranked: 10,
      grade: "A",
      payout: 55,
      walletEarned: 55,
      repEarned: 55,
      hotShift: {
        day: "2026-12-11",
        medals: ["bronze", "silver", "gold"],
        newMedals: ["gold"],
        medalCoins: 40,
      },
      podium: basePodium,
      selfNet: 2,
      guest: false,
      photos: twoPhotos,
      shop: { balance: 195, owned: new Set(), progress: { ...EMPTY_PROGRESS, rep: 180 } },
    };
  } else {
    results = {
      money: 342.5,
      fares: 7,
      poaches: 2,
      rank: 1,
      ranked: 10,
      grade: "A",
      payout: 45,
      walletEarned: 40,
      repEarned: 45,
      podium: basePodium,
      selfNet: 1,
      guest: false,
      driverName: "Mati",
      cabName: "London Cruiser",
      initialFilter,
      photos: twoPhotos,
      shop: { balance: 140, owned: new Set(), progress: { ...EMPTY_PROGRESS, rep: 120 } },
    };
  }

  const nextBtn = el(
    "button",
    { type: "button", class: "btn btn-primary" },
    el("span", {}, results.hotShift ? "Retry Hot Shift" : "Next round!"),
    el("span", { class: "results-keycap", "aria-hidden": "true" }, "ENTER"),
  );
  const garageBtn = el("button", { type: "button", class: "btn" }, "Garage");
  const view = resultsView(
    results,
    [nextBtn, garageBtn],
    { tick: () => {}, slam: () => {} },
    extras,
  );
  modalRoot.replaceChildren(view.card);

  if (openLightbox) {
    const firstPolaroid = view.card.querySelector<HTMLButtonElement>(".results-polaroid-btn");
    firstPolaroid?.click();
    if (cleanLightbox) {
      const buttons = view.card.querySelectorAll<HTMLButtonElement>(".results-lightbox-mode-btn");
      buttons[1]?.click();
    }
  }
}

void mount();
