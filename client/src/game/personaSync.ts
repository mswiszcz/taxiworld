import {
  encodePersona,
  personaSchema,
  sanitisePersona,
  type Persona,
  type ShopState,
} from "@taxiworld/shared";

const NO_PIECES: ReadonlySet<string> = new Set();

export interface PersonaSyncOptions {
  persona: string;
  unsaved: boolean;
  /** The signed-in account; undefined for guests, who keep the persona on this device only. */
  account: { id: string; put(persona: string): Promise<ShopState> } | undefined;
  session: PersonaSession;
  store(persona: string, unsaved: boolean): void;
  show(persona: string): void;
  failed(): void;
  replaced(): void;
}

/**
 * What this page session did to the persona. It outlives each garage screen. Each switch of account
 * starts a new generation; a sync of an older generation stops writing.
 */
export class PersonaSession {
  edited = false;
  private account: string | undefined;
  private generation = 0;
  private guestEdit = false;

  /** Switches to an account (undefined for a guest) and returns the current generation. */
  enter(account: string | undefined): number {
    if (account !== this.account) {
      this.guestEdit = this.account === undefined && this.edited;
      this.account = account;
      this.edited = false;
      this.generation++;
    }
    return this.generation;
  }

  current(generation: number): boolean {
    return generation === this.generation;
  }

  /** True once after a guest's edit was left behind for an account. */
  takeGuestEdit(): boolean {
    const guestEdit = this.guestEdit;
    this.guestEdit = false;
    return guestEdit;
  }
}

function serverPersona(shop: ShopState): string | undefined {
  const { persona } = shop;
  return persona !== null && personaSchema.safeParse(persona).success ? persona : undefined;
}

function guestPersona(persona: string): string {
  const parsed = personaSchema.safeParse(persona);
  return parsed.success ? encodePersona(sanitisePersona(parsed.data, NO_PIECES)) : persona;
}

/**
 * Keeps the local persona and the account's copy in step. The local copy changes at once and is
 * what the game joins with. Saves run one at a time; while one runs, only the newest request
 * waits, and a response is applied only when no newer persona was chosen meanwhile. Once the
 * player has edited in this session, the account's copy from a shop state is never adopted.
 * Without an account only free pieces are kept. After the account changes, the sync applies no
 * response and sends no further save.
 */
export class PersonaSync {
  private local: string;
  private unsaved: boolean;
  private running = false;
  private wanted: string | undefined;
  private readonly generation: number;

  constructor(private readonly options: PersonaSyncOptions) {
    this.generation = options.session.enter(options.account?.id);
    this.local = options.persona;
    this.unsaved = options.unsaved;
    if (!options.account) {
      this.local = guestPersona(options.persona);
      this.unsaved = false;
      if (this.local !== options.persona || options.unsaved) options.store(this.local, false);
    }
  }

  get persona(): string {
    return this.local;
  }

  done(persona: Persona): void {
    this.options.session.edited = true;
    this.local = encodePersona(persona);
    this.options.store(this.local, this.unsaved);
    this.options.show(this.local);
    this.save();
  }

  shop(shop: ShopState): void {
    if (!this.options.account || this.running || !this.current) return;
    const guestEdit = this.options.session.takeGuestEdit();
    if (this.unsaved) return this.save();
    if (this.options.session.edited) return;
    const server = serverPersona(shop);
    if (server === undefined) return this.save();
    if (server === this.local) return;
    this.adopt(server);
    if (guestEdit) this.options.replaced();
  }

  private save(): void {
    this.wanted = this.local;
    if (!this.running) this.next();
  }

  private next(): void {
    const persona = this.wanted;
    const account = this.options.account;
    this.wanted = undefined;
    if (persona === undefined || !account || !this.current) {
      this.running = false;
      return;
    }
    this.running = true;
    account.put(persona).then(
      (shop) => this.settle(() => this.saved(shop)),
      () => this.settle(() => this.fail()),
    );
  }

  private get current(): boolean {
    return this.options.session.current(this.generation);
  }

  private settle(apply: () => void): void {
    if (this.wanted === undefined && this.current) apply();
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
