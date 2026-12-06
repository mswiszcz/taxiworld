import { encodePersona, personaSchema, type Persona, type ShopState } from "@taxiworld/shared";

export interface PersonaSyncOptions {
  persona: string;
  unsaved: boolean;
  /** Stores a persona on the account; undefined for guests, who keep it on this device only. */
  put: ((persona: string) => Promise<ShopState>) | undefined;
  store(persona: string, unsaved: boolean): void;
  show(persona: string): void;
  failed(): void;
}

function serverPersona(shop: ShopState): string | undefined {
  const { persona } = shop;
  return persona !== null && personaSchema.safeParse(persona).success ? persona : undefined;
}

/**
 * Keeps the local persona and the account's copy in step. The local copy changes at once and is
 * what the game joins with. Saves run one at a time; while one runs, only the newest request
 * waits, and a response is applied only when no newer persona was chosen meanwhile.
 */
export class PersonaSync {
  private local: string;
  private unsaved: boolean;
  private running = false;
  private wanted: string | undefined;

  constructor(private readonly options: PersonaSyncOptions) {
    this.local = options.persona;
    this.unsaved = options.unsaved;
  }

  get persona(): string {
    return this.local;
  }

  done(persona: Persona): void {
    this.local = encodePersona(persona);
    this.options.store(this.local, this.unsaved);
    this.options.show(this.local);
    this.save();
  }

  shop(shop: ShopState): void {
    if (!this.options.put || this.running) return;
    const server = serverPersona(shop);
    if (this.unsaved || server === undefined) this.save();
    else if (server !== this.local) this.adopt(server);
  }

  private save(): void {
    this.wanted = this.local;
    if (!this.running) this.next();
  }

  private next(): void {
    const persona = this.wanted;
    const put = this.options.put;
    this.wanted = undefined;
    if (persona === undefined || !put) {
      this.running = false;
      return;
    }
    this.running = true;
    put(persona).then(
      (shop) => this.settle(() => this.saved(shop)),
      () => this.settle(() => this.fail()),
    );
  }

  private settle(apply: () => void): void {
    if (this.wanted === undefined) apply();
    this.next();
  }

  private saved(shop: ShopState): void {
    this.unsaved = false;
    const server = serverPersona(shop);
    if (server !== undefined && server !== this.local) this.adopt(server);
    else this.options.store(this.local, false);
  }

  private fail(): void {
    this.unsaved = true;
    this.options.store(this.local, true);
    this.options.failed();
  }

  private adopt(persona: string): void {
    this.local = persona;
    this.options.store(persona, this.unsaved);
    this.options.show(persona);
  }
}
