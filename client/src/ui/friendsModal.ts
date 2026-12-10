import { PARTY, extractPartyCode, hasLookalikeCodeChar } from "@taxiworld/shared";
import { el, setText } from "./dom.ts";
import { prefersReducedMotion, springAnimate } from "./spring.ts";
import "./friendsModal.css";

export interface FriendsModalOptions {
  reducedMotion?: boolean;
  onJoin: (code: string) => Promise<void>;
  onCreate: () => Promise<void>;
}

export interface FriendsModal {
  dialog: HTMLDialogElement;
  open: () => void;
  close: () => void;
  dispose: () => void;
}

type BusyKind = "join" | "create" | null;

function sanitizeCodeInput(raw: string): string {
  return raw
    .replace(/[\s-]+/g, "")
    .toUpperCase()
    .slice(0, PARTY.codeLength);
}

export function createFriendsModal(options: FriendsModalOptions): FriendsModal {
  const closeBtn = el(
    "button",
    { type: "button", class: "friends-modal-close", "aria-label": "Close" },
    "×",
  );
  const input = el("input", {
    id: "friends-room-code",
    type: "text",
    class: "friends-code-input",
    placeholder: "K7QM",
    maxlength: 64,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
    enterkeyhint: "go",
    "aria-describedby": "friends-code-error",
  });
  const joinBtn = el(
    "button",
    { type: "submit", class: "btn btn-primary friends-modal-btn" },
    "Join Room",
  );
  const errorLine = el("p", {
    id: "friends-code-error",
    class: "friends-modal-error",
    role: "alert",
    hidden: true,
  });
  const createBtn = el(
    "button",
    { type: "button", class: "btn friends-modal-btn" },
    "Create Private Room",
  );
  const joinForm = el(
    "form",
    { class: "friends-join-form", novalidate: true },
    el("label", { for: "friends-room-code", class: "friends-code-label" }, "Enter room code"),
    input,
    errorLine,
    joinBtn,
  );
  const dialog = el(
    "dialog",
    { class: "panel modal-card friends-modal", "aria-labelledby": "friends-modal-title" },
    el(
      "div",
      { class: "friends-modal-head" },
      el(
        "h2",
        { id: "friends-modal-title", class: "friends-modal-title ink" },
        "Play with Friends",
      ),
      closeBtn,
    ),
    el("p", { class: "friends-modal-sub" }, "Race 2–8 friends in a private London room."),
    joinForm,
    el("div", { class: "friends-modal-divider" }, el("span", {}, "or")),
    createBtn,
  );

  let busy: BusyKind = null;
  let disposed = false;

  function setError(message: string): void {
    setText(errorLine, message);
    errorLine.hidden = message === "";
    input.setAttribute("aria-invalid", String(message !== ""));
  }

  function setBusy(next: BusyKind): void {
    busy = next;
    const locked = next !== null;
    input.disabled = locked;
    joinBtn.disabled = locked;
    createBtn.disabled = locked;
    closeBtn.disabled = locked;
    setText(joinBtn, next === "join" ? "Joining…" : "Join Room");
    setText(createBtn, next === "create" ? "Creating…" : "Create Private Room");
  }

  function closeDialog(): void {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    dialog.removeAttribute("open");
  }

  input.addEventListener("paste", (event) => {
    const pasted = event.clipboardData?.getData("text") ?? "";
    const extracted = extractPartyCode(pasted);
    if (!extracted) return;
    event.preventDefault();
    input.value = extracted;
    setError("");
  });

  input.addEventListener("input", () => {
    const cleaned = sanitizeCodeInput(input.value);
    if (input.value !== cleaned) input.value = cleaned;
    setError("");
  });

  joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy !== null) return;
    const raw = input.value.trim();
    const code = extractPartyCode(raw);
    if (!code) {
      const lookalike = raw.length > 0 && hasLookalikeCodeChar(raw);
      setError(
        lookalike ? "Room codes never use 0, 1, I, L, or O." : "Enter a 4-letter room code.",
      );
      input.focus();
      return;
    }
    input.value = code;
    setError("");
    setBusy("join");
    void options
      .onJoin(code)
      .then(() => {
        if (!disposed) closeDialog();
      })
      .catch((error: unknown) => {
        if (disposed) return;
        setError(error instanceof Error ? error.message : "Couldn't join that room.");
        setBusy(null);
        input.focus();
        input.select?.();
      });
  });

  createBtn.addEventListener("click", () => {
    if (busy !== null) return;
    setError("");
    setBusy("create");
    void options
      .onCreate()
      .then(() => {
        if (!disposed) closeDialog();
      })
      .catch((error: unknown) => {
        if (disposed) return;
        setError(error instanceof Error ? error.message : "Couldn't create a room.");
        setBusy(null);
      });
  });

  closeBtn.addEventListener("click", () => {
    if (busy === null) closeDialog();
  });

  dialog.addEventListener("cancel", (event) => {
    if (busy !== null) event.preventDefault();
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && busy === null) closeDialog();
  });

  return {
    dialog,
    open() {
      setError("");
      setBusy(null);
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      if (!(options.reducedMotion ?? prefersReducedMotion())) {
        springAnimate(
          dialog,
          (s) => ({
            opacity: Math.min(1, s * 2.2),
            transform: `scale(${(0.88 + s * 0.12).toFixed(3)})`,
          }),
          { duration: 320, stiffness: 340, damping: 16 },
        );
      }
      input.focus();
    },
    close() {
      if (busy === null) closeDialog();
    },
    dispose() {
      disposed = true;
      dialog.remove();
    },
  };
}
