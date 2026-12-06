/**
 * Asks for one badge per distinct persona string and keeps the answer. `changed` runs when a
 * badge arrives; a failed badge is not asked for again and logs one warning.
 */
export class BadgeRequests {
  private readonly urls = new Map<string, string | undefined>();

  constructor(
    private readonly request: (persona: string) => Promise<string>,
    private readonly changed: () => void,
  ) {}

  url(persona: string): string | undefined {
    if (!this.urls.has(persona)) {
      this.urls.set(persona, undefined);
      this.request(persona).then(
        (url) => {
          this.urls.set(persona, url);
          this.changed();
        },
        (error: unknown) => console.warn("Persona badge did not render", error),
      );
    }
    return this.urls.get(persona);
  }
}
