import {
  CAB_BODIES,
  CAR_IDS,
  PASSENGER_KINDS,
  encodePersona,
  personaSchema,
  quickChatWheelSchema,
  randomPersona,
  type AuthResponse,
  type CabBody,
  type CarId,
  type PassengerKind,
  type QuickChatId,
} from "@taxiworld/shared";
import type { TouchLayout } from "../input/touchPad.ts";
import { normalizeAudioSettings, type AudioSettings } from "../audio/audioSettings.ts";
import { applyColorblindClass } from "../game/colorblind.ts";

const SESSION_KEY = "taxiworld.session";
const LOADOUT_KEY = "taxiworld.loadout";
const NAME_KEY = "taxiworld.name";
const AUDIO_SETTINGS_KEY = "taxiworld.audio";
const PARTY_KEY = "taxiworld.party";
const GUIDE_ARROW_KEY = "taxiworld.guideArrow";
const COLORBLIND_KEY = "taxiworld.colorblind";
const GPS_KEY = "taxiworld.gps";
const SEEN_PASSENGER_INTROS_KEY = "taxiworld.seenPassengerIntros";
const NEW_PASSENGER_PICKUPS_KEY = "taxiworld.newPassengerPickups";
const SOLO_INTRO_KEY = "taxiworld.soloIntroDone";
const TOUCH_LAYOUT_KEY = "taxiworld:touchLayout";
const STREAK_AUTO_SHOWN_KEY = "taxiworld.streakAutoShownDay";

export type Session = AuthResponse;

export interface Loadout {
  car: CarId;
  persona: string;
  body: CabBody;
  personaUnsaved?: boolean;
  emoteWheel?: QuickChatId[];
}

const DEFAULT_LOADOUT = { car: "cabbie", body: "hackney" } as const;

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

function isSession(value: unknown): value is Session {
  if (typeof value !== "object" || value === null) return false;
  const { token, user } = value as Partial<Session>;
  return (
    typeof token === "string" &&
    typeof user?.id === "string" &&
    typeof user.username === "string" &&
    typeof user.guest === "boolean"
  );
}

export function loadSession(): Session | undefined {
  const value = read(SESSION_KEY);
  return isSession(value) ? value : undefined;
}

export function saveSession(session: Session | undefined): void {
  write(SESSION_KEY, session);
}

export function loadLoadout(): Loadout {
  const value = read(LOADOUT_KEY) as Partial<Loadout> | undefined;
  const car = CAR_IDS.find((id) => id === value?.car) ?? DEFAULT_LOADOUT.car;
  const body = CAB_BODIES.find((id) => id === value?.body) ?? DEFAULT_LOADOUT.body;
  const parsedWheel = quickChatWheelSchema.safeParse(value?.emoteWheel);
  const emoteWheel = parsedWheel.success ? parsedWheel.data : undefined;
  const stored = value?.persona;
  const persona =
    typeof stored === "string" && personaSchema.safeParse(stored).success ? stored : undefined;
  if (persona) {
    return {
      car,
      persona,
      body,
      ...(value?.personaUnsaved === true && { personaUnsaved: true }),
      ...(emoteWheel && { emoteWheel }),
    };
  }
  const loadout: Loadout = {
    car,
    persona: encodePersona(randomPersona(Math.random)),
    body,
    ...(emoteWheel && { emoteWheel }),
  };
  saveLoadout(loadout);
  return loadout;
}

export function saveLoadout(loadout: Loadout): void {
  write(LOADOUT_KEY, loadout);
}

export function loadName(): string {
  const value = read(NAME_KEY);
  return typeof value === "string" ? value : "";
}

export function saveName(name: string): void {
  write(NAME_KEY, name);
}

export function loadPartyCode(): string | undefined {
  const value = read(PARTY_KEY);
  return typeof value === "string" ? value : undefined;
}

export function savePartyCode(code: string | undefined): void {
  write(PARTY_KEY, code);
}

export function loadAudioSettings(mutedByDefault: boolean): AudioSettings {
  return normalizeAudioSettings(read(AUDIO_SETTINGS_KEY), mutedByDefault);
}

export function saveAudioSettings(settings: AudioSettings): void {
  write(AUDIO_SETTINGS_KEY, settings);
}

export function loadGuideArrow(): boolean {
  return read(GUIDE_ARROW_KEY) !== false;
}

export function saveGuideArrow(shown: boolean): void {
  write(GUIDE_ARROW_KEY, shown);
}

export function loadColorblind(): boolean {
  return read(COLORBLIND_KEY) === true;
}

export function saveColorblind(on: boolean): void {
  write(COLORBLIND_KEY, on);
  applyColorblindClass(on);
}

export function loadTouchLayout(): TouchLayout {
  const value = read(TOUCH_LAYOUT_KEY);
  return value === "stick" || value === "arcade" ? value : "arcade";
}

export function saveTouchLayout(layout: TouchLayout): void {
  write(TOUCH_LAYOUT_KEY, layout);
}

export function loadGps(): boolean {
  return read(GPS_KEY) !== false;
}

export function saveGps(on: boolean): void {
  write(GPS_KEY, on);
}

function readPassengerList(key: string): PassengerKind[] {
  const value = read(key);
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PassengerKind =>
    (PASSENGER_KINDS as readonly string[]).includes(String(item)),
  );
}

export function loadSeenPassengerIntros(): PassengerKind[] {
  return readPassengerList(SEEN_PASSENGER_INTROS_KEY);
}

export function markPassengerIntroSeen(kind: PassengerKind): void {
  const current = loadSeenPassengerIntros();
  if (current.includes(kind)) return;
  write(SEEN_PASSENGER_INTROS_KEY, [...current, kind]);
}

export function addPendingNewPassenger(kind: PassengerKind): void {
  const current = readPassengerList(NEW_PASSENGER_PICKUPS_KEY);
  if (current.includes(kind)) return;
  write(NEW_PASSENGER_PICKUPS_KEY, [...current, kind]);
}

export function consumePendingNewPassenger(kind: PassengerKind): boolean {
  const current = readPassengerList(NEW_PASSENGER_PICKUPS_KEY);
  if (!current.includes(kind)) return false;
  write(
    NEW_PASSENGER_PICKUPS_KEY,
    current.filter((entry) => entry !== kind),
  );
  return true;
}

export function loadSoloIntroDone(): boolean {
  return read(SOLO_INTRO_KEY) === true;
}

export function saveSoloIntroDone(done: boolean): void {
  write(SOLO_INTRO_KEY, done);
}

export function loadStreakAutoShownDay(): string | null {
  const value = read(STREAK_AUTO_SHOWN_KEY);
  return typeof value === "string" ? value : null;
}

export function saveStreakAutoShownDay(day: string): void {
  write(STREAK_AUTO_SHOWN_KEY, day);
}
