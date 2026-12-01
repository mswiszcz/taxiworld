import { errorText } from "../api.ts";
import { field, h } from "../dom.ts";
import type { Page } from "../page.ts";

export const loginPage: Page = (root, ctx) => {
  const email = h("input", { type: "email", name: "email", autocomplete: "email", required: true });
  const password = h("input", {
    type: "password",
    name: "password",
    autocomplete: "current-password",
    required: true,
  });
  const error = h("p", { role: "alert", class: "form-error" });
  const submit = h("button", { type: "submit", class: "button primary" }, "Log in");
  const form = h(
    "form",
    { class: "auth-form" },
    field("Email", email),
    field("Password", password),
    error,
    submit,
    h(
      "p",
      { class: "auth-switch" },
      "New here? ",
      h("a", { href: "#/signup" }, "Create an advertiser account"),
    ),
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    submit.disabled = true;
    try {
      await ctx.api.login({ email: email.value, password: password.value });
      await ctx.refreshMe();
      ctx.navigate("#/creatives");
    } catch (failure) {
      error.textContent = errorText(failure);
    } finally {
      submit.disabled = false;
    }
  });

  root.append(h("section", { class: "auth-card" }, h("h1", {}, "Log in"), form));
};
