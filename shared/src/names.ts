export type Rand = () => number;

const FIRST_NAMES = [
  "Ruby",
  "Amara",
  "Priya",
  "Noah",
  "Liam",
  "Chloe",
  "Mateo",
  "Aisha",
  "Kwame",
  "Sofia",
  "Yusuf",
  "Freya",
  "Tomasz",
  "Zara",
  "Dev",
  "Ines",
  "Hugo",
  "Mabel",
  "Sid",
  "Jomo",
  "Leila",
  "Oscar",
  "Nadia",
  "Ravi",
  "Elif",
  "Felix",
  "Mei",
  "Omar",
  "Lucia",
  "Ashok",
  "Grace",
  "Kofi",
  "Hana",
  "Jack",
  "Ayo",
  "Ingrid",
  "Mustafa",
  "Rosa",
  "Ezra",
  "Yara",
  "Connor",
  "Bella",
  "Tariq",
  "Sunita",
  "Marcus",
  "Ada",
  "Ife",
  "Joe",
  "Lottie",
  "Dot",
];

const SURNAMES = [
  "Okafor",
  "Patel",
  "Murphy",
  "Hughes",
  "Kowalski",
  "Nguyen",
  "Adeyemi",
  "Clarke",
  "Haddad",
  "Novak",
  "Brennan",
  "Osei",
  "Lindqvist",
  "Reyes",
  "Singh",
  "Walsh",
  "Mensah",
  "Ferreira",
  "Hussain",
  "Doyle",
  "Kaur",
  "Abbott",
  "Rossi",
  "Ibrahim",
  "Thorne",
  "Pryce",
  "Campbell",
  "Ahmed",
  "Dubois",
  "Fraser",
  "Chen",
  "Moreau",
  "Byrne",
  "Edwards",
  "Mahmoud",
  "Quinn",
  "Bakshi",
  "Goldberg",
  "Lewis",
  "Owusu",
  "Foster",
  "Kaplan",
  "Marsh",
  "Yilmaz",
  "Sato",
  "Harper",
  "Kelly",
  "Ndiaye",
];

const ADJECTIVES = [
  "Swift",
  "Midnight",
  "Turbo",
  "Lucky",
  "Rapid",
  "Nippy",
  "Zippy",
  "Speedy",
  "Fearless",
  "Sneaky",
  "Brisk",
  "Dodgy",
  "Bouncy",
  "Cheeky",
  "Daring",
  "Fizzy",
  "Gritty",
  "Hasty",
  "Jolly",
  "Keen",
  "Loud",
  "Mighty",
  "Nimble",
  "Plucky",
  "Quick",
  "Rowdy",
  "Savvy",
  "Sunny",
  "Tipsy",
  "Wacky",
  "Breezy",
  "Chatty",
  "Dapper",
  "Frisky",
  "Gusty",
  "Jazzy",
  "Mellow",
  "Nifty",
  "Peppy",
  "Snappy",
  "Spry",
  "Zesty",
];

function pick<T>(items: readonly T[], rand: Rand): T {
  return items[Math.floor(rand() * items.length)]!;
}

function mulberry32(seed: number): Rand {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomName(rand: Rand = Math.random): string {
  return `${pick(FIRST_NAMES, rand)} ${pick(SURNAMES, rand)}`;
}

export function nameFromSeed(seed: number): string {
  return randomName(mulberry32(seed));
}

export function randomCabName(rand: Rand = Math.random): string {
  return `${pick(ADJECTIVES, rand)}${pick(FIRST_NAMES, rand)}`;
}
