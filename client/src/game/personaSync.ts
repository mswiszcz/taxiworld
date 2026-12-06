import {
  encodePersona,
  personaSchema,
  sanitisePersona,
  type Persona,
  type ShopState,
} from "@taxiworld/shared";

const NO_ITEMS: ReadonlySet<string> = new Set();

export interface PersonaSyncOptions {
  persona: string;
  unsaved: boolean;
  /** The session's owner, an account or a guest; undefined without a session (device only). */
  owner: { id: string; put(persona: string): Promise<ShopState> } | undefined;
  session: PersonaSession;
  store(persona: string, unsaved: boolean): void;
  show(persona: string): void;
  failed(): void;
  replaced(): void;
}

/**
 * What this page session did to the persona. It outlives each garage screen. Each switch of owner
 * starts a new generation; a sync of an older generation stops writing.
 */
export class PersonaSession {
  edited = false;
  private owner: string | undefined;
  private generation = 0;
  private leftEdit = false;

  /** Switches to an owner (undefined without a session) and returns the current generation. */
  enter(owner: string | undefined): number {
    if (owner !== this.owner) {
      this.leftEdit = this.edited;
      this.owner = owner;
      this.edited = false;
      this.generation++;
    }
    return this.generation;
  }

  current(generation: number): boolean {
    return generation === this.generation;
  }

  /** True once after an edit was left behind for the next owner. */
  takeLeftEdit(): boolean {
    const leftEdit = this.leftEdit;
    this.leftEdit = false;
    return leftEdit;
  }
}

function serverPersona(shop: ShopState): string | undefined {
  const { persona } = shop;
  return persona !== null && personaSchema.safeParse(persona).success ? persona : undefined;
}

function freePersona(persona: string): string {
  const parsed = personaSchema.safeParse(persona);
  return parsed.success ? encodePersona(sanitisePersona(parsed.data, NO_ITEMS)) : persona;
}

/**
 * Keeps the local persona and the owner's server copy in step. The local copy changes at once and
 * is what the game joins with. Saves run one at a time; while one runs, only the newest request
 * waits, and a response is applied only when no newer persona was chosen meanwhile. Once the
 * player has edited in this session, the server copy from a shop state is never adopted.
 * Without a session only free items are kept. After the owner changes, the sync applies no
 * response and sends no further save.
 */
export class PersonaSync {
  private local: string;
  private unsaved: boolean;
  private running = false;
  private wanted: string | undefined;
  private readonly generation: number;

  constructor(private readonly options: PersonaSyncOptions) {
    this.generation = options.session.enter(options.owner?.id);
    this.local = options.persona;
    this.unsaved = options.unsaved;
    if (!options.owner) {
      this.local = freePersona(options.persona);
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
    if (!this.options.owner || this.running || !this.current) return;
    const leftEdit = this.options.session.takeLeftEdit();
    if (this.unsaved) return this.save();
    if (this.options.session.edited) return;
    const server = serverPersona(shop);
    if (server === undefined) return this.save();
    if (server === this.local) return;
    this.adopt(server);
    if (leftEdit) this.options.replaced();
  }

  private save(): void {
    this.wanted = this.local;
    if (!this.running) this.next();
  }

  private next(): void {
    const persona = this.wanted;
    const owner = this.options.owner;
    this.wanted = undefined;
    if (persona === undefined || !owner || !this.current) {
      this.running = false;
      return;
    }
    this.running = true;
    owner.put(persona).then(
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
