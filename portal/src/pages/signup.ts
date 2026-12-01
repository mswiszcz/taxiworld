import { AD_ERRORS, AD_PASSWORD_MIN_LENGTH } from "@taxiworld/shared";
import { errorText } from "../api.ts";
import { field, h } from "../dom.ts";
import type { Page } from "../page.ts";

export const signupPage: Page = (root, ctx) => {
  const email = h("input", { type: "email", name: "email", autocomplete: "email", required: true });
  const company = h("input", {
    type: "text",
    name: "company",
    autocomplete: "organization",
    required: true,
  });
  const password = h("input", {
    type: "password",
    name: "password",
    autocomplete: "new-password",
    minlength: String(AD_PASSWORD_MIN_LENGTH),
    required: true,
  });
  const terms = h("input", { type: "checkbox", name: "acceptTerms" });
  const error = h("p", { role: "alert", class: "form-error" });
  const submit = h("button", { type: "submit", class: "button primary" }, "Create account");
  const form = h(
    "form",
    { class: "auth-form" },
    field("Company", company),
    field("Email", email),
    field(`Password (at least ${AD_PASSWORD_MIN_LENGTH} characters)`, password),
    h(
      "label",
      { class: "check" },
      terms,
      h("span", {}, "I accept the ", h("a", { href: "#/terms" }, "advertiser terms")),
    ),
    error,
    submit,
    h(
      "p",
      { class: "auth-switch" },
      "Already have an account? ",
      h("a", { href: "#/login" }, "Log in"),
    ),
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    if (!terms.checked) {
      error.textContent = AD_ERRORS.termsRequired;
      return;
    }
    submit.disabled = true;
    try {
      await ctx.api.signup({
        email: email.value,
        company: company.value,
        password: password.value,
        acceptTerms: true,
      });
      await ctx.refreshMe();
      ctx.navigate("#/creatives");
    } catch (failure) {
      error.textContent = errorText(failure);
    } finally {
      submit.disabled = false;
    }
  });

  root.append(h("section", { class: "auth-card" }, h("h1", {}, "Create account"), form));
};
