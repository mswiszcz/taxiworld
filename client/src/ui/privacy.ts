import { el } from "./dom.ts";

interface NoticeSection {
  heading: string;
  lines: readonly string[];
}

export const PRIVACY_NOTICE: readonly NoticeSection[] = [
  {
    heading: "What our server stores",
    lines: [
      "As a guest: a random player id, the cab name you choose. Guest progress is kept for as long as this browser keeps its data and you come back within 400 days.",
      "With an account: your username and a password hash, or your CrazyGames user id if you sign in through CrazyGames. Account sessions expire after 7 days.",
      "Your progress: Cab Coins and their history, the items you own and equip, your saved persona, challenge progress, and your finished shifts (city, car, money, fares, time) for the leaderboards.",
      "Game statistics per shift and loading times, linked to your player id, so we can balance and improve the game.",
      "Which billboards you saw, for 5 minutes, so each billboard view is counted once per advertiser campaign.",
      "This data has no automatic deletion yet.",
    ],
  },
  {
    heading: "On your device",
    lines: [
      "Your browser's local storage keeps your session, cab name, car and persona, sound setting and last party code.",
      "Your browser also caches city geometry locally so levels load faster.",
    ],
  },
  {
    heading: "Your IP address",
    lines: [
      "Our server sees your IP address. It is held in memory to limit request rates and is written to our server logs with each request.",
    ],
  },
  {
    heading: "No trackers",
    lines: [
      "We use no third-party analytics, trackers or advertising cookies. Billboards in the city come from our own server.",
    ],
  },
  {
    heading: "Game portals",
    lines: [
      "When you play on CrazyGames or Poki, their SDK runs inside the game for ads and, on CrazyGames, accounts. Their own privacy policies apply to it.",
    ],
  },
];

export interface PrivacyNotice {
  button: HTMLButtonElement;
  dialog: HTMLDialogElement;
}

export function privacyNotice(): PrivacyNotice {
  const title = el("h2", { id: "privacy-title" }, "Privacy");
  const close = el("button", { type: "button", class: "btn btn-link dialog-close" }, "Close");
  const dialog = el(
    "dialog",
    { class: "panel notice-dialog", "aria-labelledby": "privacy-title" },
    title,
    ...PRIVACY_NOTICE.map(({ heading, lines }) =>
      el(
        "section",
        {},
        el("h3", {}, heading),
        ...lines.map((line) => el("p", { class: "muted" }, line)),
      ),
    ),
    close,
  );
  close.addEventListener("click", () => dialog.close());
  const button = el("button", { type: "button", class: "btn btn-link" }, "Privacy");
  button.addEventListener("click", () => {
    dialog.showModal();
    close.focus();
  });
  return { button, dialog };
}
