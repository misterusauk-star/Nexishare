// Names of bio block types: pure rules, no database.

const ALIASES: Record<string, string> = {
  signup: "subscribe", sign_up: "subscribe", email: "subscribe", newsletter: "subscribe", email_signup: "subscribe", email_capture: "subscribe",
  contact: "contact_form", form: "contact_form",
  heading: "header", title: "header", paragraph: "text",
  url: "link", button: "link",
};

/** Maps common alternative names to the real block type (for example "signup" to "subscribe"). Unknown names are returned unchanged. */
export function normalizeBlockType(t: string): string {
  const k = t.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALIASES[k] ?? k;
}
