import type { AuthMode } from "../app/api.ts";
import type { Session } from "../app/storage.ts";
import { renderAuthForm } from "./authForm.ts";
import { el } from "./dom.ts";

export interface AuthDialog {
  dialog: HTMLDialogElement;
  open: (mode: AuthMode) => void;
}

export function authDialog(
  authenticated: (session: Session) => void,
  guestToken: string | undefined,
): AuthDialog {
  const close = el("button", { type: "button", class: "btn btn-link dialog-close" }, "Close");
  const slot = el("div");
  const dialog = el(
    "dialog",
    { class: "panel auth-dialog", "aria-label": "Log in or register" },
    slot,
    el(
      "p",
      { class: "muted" },
      "An account keeps your shifts on the Day, Week and All-time boards, and your Cab Coins.",
    ),
    close,
  );
  close.addEventListener("click", () => dialog.close());
  function open(mode: AuthMode): void {
    slot.replaceChildren(
      renderAuthForm(
        (session) => {
          dialog.close();
          authenticated(session);
        },
        { mode, guestToken },
      ),
    );
    dialog.showModal();
    dialog.querySelector("input")?.focus();
  }
  return { dialog, open };
}

function signedIn(account: Session): HTMLElement {
  return el("span", { class: "muted" }, "Signed in as ", el("strong", {}, account.user.username));
}

export function accountArea(options: {
  account: Session | undefined;
  ownAccounts: boolean;
  auth: AuthDialog | undefined;
  login: (() => void) | undefined;
  logout: () => void;
}): HTMLElement {
  const { account, auth, login } = options;
  if (account) {
    if (!options.ownAccounts) return el("div", { class: "account" }, signedIn(account));
    const logout = el("button", { type: "button", class: "btn btn-link" }, "Log out");
    logout.addEventListener("click", options.logout);
    return el("div", { class: "account" }, signedIn(account), logout);
  }
  if (options.ownAccounts) {
    const open = el("button", { type: "button", class: "btn" }, "Log in / Register");
    open.addEventListener("click", () => auth?.open("login"));
    return el("div", { class: "account" }, open);
  }
  if (!login) return el("div", { class: "account" });
  const button = el("button", { type: "button", class: "btn btn-link" }, "Log in");
  button.addEventListener("click", login);
  return el("div", { class: "account" }, button);
}
