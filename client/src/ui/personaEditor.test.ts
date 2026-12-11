import { DEFAULT_QUICK_CHAT_WHEEL, defaultPersona, type QuickChatId } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { personaEditor } from "./personaEditor.ts";

class MockElement {
  className = "";
  textContent = "";
  hidden = false;
  disabled = false;
  tabIndex = 0;
  readonly attrs = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly style = { setProperty: vi.fn() };
  readonly children: MockElement[] = [];
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(readonly tagName: string) {}

  setAttribute(key: string, value: string): void {
    this.attrs.set(key, value);
    if (key === "class") this.className = value;
    else if (key === "hidden") this.hidden = true;
    else if (key === "tabindex") this.tabIndex = Number(value);
    else if (key.startsWith("data-")) {
      const camel = key.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = value;
    }
  }

  getAttribute(key: string): string | null {
    return this.attrs.get(key) ?? null;
  }

  append(...items: (MockElement | string | null | undefined | false)[]): void {
    for (const item of items) {
      if (!item) continue;
      if (typeof item === "string") this.textContent += item;
      else {
        this.children.push(item);
        this.textContent += item.textContent;
      }
    }
  }

  replaceChildren(...items: (MockElement | string | null | undefined | false)[]): void {
    this.children.length = 0;
    this.textContent = "";
    this.append(...items);
  }

  addEventListener(event: string, fn: () => void): void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(fn);
    this.listeners.set(event, set);
  }

  click(): void {
    for (const fn of this.listeners.get("click") ?? []) fn();
  }

  focus(): void {
    (document as unknown as { activeElement: unknown }).activeElement = this;
  }

  contains(target: unknown): boolean {
    if (target === this) return true;
    return this.children.some((child) => child.contains(target));
  }

  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    const match = (node: MockElement): boolean => {
      if (selector === "[data-key]") return "key" in node.dataset;
      if (selector.startsWith("[data-key=")) {
        const expected = selector.slice(11, -2);
        return node.dataset.key === expected;
      }
      return false;
    };
    const visit = (node: MockElement): void => {
      for (const child of node.children) {
        if (match(child)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }
}

function findByKey(root: HTMLElement, key: string): MockElement | undefined {
  return (root as unknown as MockElement).querySelectorAll(`[data-key="${key}"]`)[0];
}

function findById(root: HTMLElement, id: string): MockElement | undefined {
  const visit = (node: MockElement): MockElement | undefined => {
    if (node.getAttribute("id") === id) return node;
    for (const child of node.children) {
      const hit = visit(child);
      if (hit) return hit;
    }
    return undefined;
  };
  return visit(root as unknown as MockElement);
}

describe("personaEditor emote preview", () => {
  const prevDoc = globalThis.document;
  const prevHtmlElement = globalThis.HTMLElement;

  afterEach(() => {
    globalThis.document = prevDoc;
    globalThis.HTMLElement = prevHtmlElement;
  });

  function setupDom(): void {
    globalThis.HTMLElement = MockElement as unknown as typeof HTMLElement;
    globalThis.document = {
      activeElement: null,
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    } as unknown as Document;
  }

  it("lets players preview any locked or owned emote before buying and replay via wheel slot or Test button", () => {
    setupDom();
    const previewed: QuickChatId[] = [];
    const editor = personaEditor({
      owned: () => new Set<string>(),
      balance: () => 500,
      guest: false,
      buy: async () => undefined,
      done: () => undefined,
      onOpen: () => undefined,
      onPreview: () => undefined,
      onPreviewEmote: (emote) => previewed.push(emote),
      onFocus: () => undefined,
      onClose: () => undefined,
    });

    editor.open(defaultPersona("male"), DEFAULT_QUICK_CHAT_WHEEL);
    findById(editor.element, "persona-tab-emotes")!.click();

    // Clicking any locked emote tile previews it immediately, stages it into slot 1, and shows Buy CTA
    for (const lockedId of ["tooth", "cry", "fart", "pig", "chicken"] as const) {
      findByKey(editor.element, `emote:${lockedId}`)!.click();
      expect(previewed.at(-1)).toBe(lockedId);
      expect(findByKey(editor.element, `buy:${lockedId}`)).toBeDefined();
    }

    // Clicking the Test button replays the active slot's emote (even while locked)
    findByKey(editor.element, "emote-test")!.click();
    expect(previewed.at(-1)).toBe("chicken");

    // Clicking another wheel slot previews that slot's emote and switches active slot
    findByKey(editor.element, "wheel-slot:2")!.click();
    expect(previewed.at(-1)).toBe(DEFAULT_QUICK_CHAT_WHEEL[2]);

    findByKey(editor.element, "emote-test")!.click();
    expect(previewed.at(-1)).toBe(DEFAULT_QUICK_CHAT_WHEEL[2]);
  });
});
