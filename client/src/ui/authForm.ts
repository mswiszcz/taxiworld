import { PASSWORD_MIN_LENGTH } from "@taxiworld/shared";
import { ApiError, authenticate, type AuthMode } from "../app/api.ts";
import type { Session } from "../app/storage.ts";
import { validateCredentials, type CredentialErrors } from "../app/validation.ts";
import { el } from "./dom.ts";

const COPY: Record<AuthMode, { title: string; submit: string; toggle: string }> = {
  login: { title: "Clock in", submit: "Log in", toggle: "New driver? Create an account" },
  register: {
    title: "Get your badge",
    submit: "Create account",
    toggle: "Have an account? Log in",
  },
};

function field(id: string, label: string, input: HTMLInputElement, hint: string) {
  const error = el("p", { class: "field-error", id: `${id}-error`, role: "alert" });
  input.id = id;
  input.setAttribute("aria-describedby", `${id}-hint ${id}-error`);
  const wrapper = el(
    "div",
    { class: "field" },
    el("label", { for: id }, label),
    input,
    el("p", { class: "field-hint", id: `${id}-hint` }, hint),
    error,
  );
  return { wrapper, error };
}

export interface AuthFormOptions {
  mode?: AuthMode;
  guestToken?: string;
}

export function renderAuthForm(
  onAuthenticated: (session: Session) => void,
  { mode: initialMode = "login", guestToken }: AuthFormOptions = {},
): HTMLFormElement {
  let mode = initialMode;
  const username = el("input", {
    name: "username",
    autocomplete: "username",
    required: true,
    maxlength: 20,
  });
  const password = el("input", {
    name: "password",
    type: "password",
    required: true,
    autocomplete: "current-password",
  });
  const usernameField = field(
    "auth-username",
    "Username",
    username,
    "3-20 letters, digits or underscores.",
  );
  const passwordField = field(
    "auth-password",
    "Password",
    password,
    `At least ${PASSWORD_MIN_LENGTH} characters.`,
  );
  const title = el("h2", { id: "auth-title" });
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  const toggle = el("button", { type: "button", class: "btn btn-link" });
  const formError = el("p", { class: "form-error", role: "alert", "aria-live": "assertive" });

  const form = el(
    "form",
    { class: "auth-form", "aria-labelledby": "auth-title", novalidate: true },
    title,
    usernameField.wrapper,
    passwordField.wrapper,
    formError,
    submit,
    toggle,
  );

  function showErrors(errors: CredentialErrors): void {
    usernameField.error.textContent = errors.username ?? "";
    passwordField.error.textContent = errors.password ?? "";
    username.setAttribute("aria-invalid", String(Boolean(errors.username)));
    password.setAttribute("aria-invalid", String(Boolean(errors.password)));
  }

  function applyMode(): void {
    title.textContent = COPY[mode].title;
    submit.textContent = COPY[mode].submit;
    toggle.textContent = COPY[mode].toggle;
    password.autocomplete = mode === "login" ? "current-password" : "new-password";
    formError.textContent = "";
    showErrors({});
  }

  toggle.addEventListener("click", () => {
    mode = mode === "login" ? "register" : "login";
    applyMode();
  });

  for (const input of [username, password]) {
    input.addEventListener("blur", () => {
      if (input.value === "") return;
      const errors = validateCredentials(username.value, password.value);
      if (input === username) usernameField.error.textContent = errors.username ?? "";
      else passwordField.error.textContent = errors.password ?? "";
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    const errors = validateCredentials(username.value.trim(), password.value);
    showErrors(errors);
    if (errors.username) return username.focus();
    if (errors.password) return password.focus();

    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      onAuthenticated(await authenticate(mode, username.value.trim(), password.value, guestToken));
    } catch (error) {
      formError.textContent =
        error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
    } finally {
      submit.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });

  applyMode();
  return form;
}
