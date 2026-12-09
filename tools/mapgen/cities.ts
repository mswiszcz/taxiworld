export interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface CityConfig {
  id: string;
  name: string;
  bbox: BBox;
  expectWater: boolean;
  verticalScale: number;
  driveSide?: "left" | "right";
  featuredLandmarks: string[];
}

export const CITIES: Record<string, CityConfig> = {
  london: {
    id: "london",
    name: "London",
    bbox: { south: 51.4985, west: -0.142, north: 51.5135, east: -0.11 },
    expectWater: true,
    verticalScale: 3,
    driveSide: "left",
    featuredLandmarks: [
      "Trafalgar Square",
      "Big Ben",
      "Westminster Abbey",
      "London Eye",
      "National Gallery",
      "Charing Cross",
      "London Waterloo",
      "Covent Garden Market",
      "Leicester Square",
      "Piccadilly Circus",
      "Downing Street",
      "Horse Guards",
      "Somerset House",
      "Parliament Square",
      "Royal Opera House",
      "Churchill War Rooms",
      "Cleopatra's Needle",
      "Royal Festival Hall",
      "St Martin-in-the-Fields",
      "London Transport Museum",
      "Banqueting House",
      "Chinatown",
      "Embankment",
      "Westminster",
    ],
  },
  "london-westminster": {
    id: "london-westminster",
    name: "Westminster & the Eye",
    bbox: { south: 51.4985, west: -0.1305, north: 51.507, east: -0.1165 },
    expectWater: true,
    verticalScale: 3,
    driveSide: "left",
    featuredLandmarks: [
      "Big Ben",
      "Westminster Abbey",
      "London Eye",
      "Downing Street",
      "Horse Guards",
      "Parliament Square",
      "Churchill War Rooms",
      "Banqueting House",
      "Westminster",
    ],
  },
  "london-covent-garden": {
    id: "london-covent-garden",
    name: "Covent Garden & the Strand",
    bbox: { south: 51.5055, west: -0.1285, north: 51.5135, east: -0.1145 },
    expectWater: true,
    verticalScale: 3,
    driveSide: "left",
    featuredLandmarks: [
      "Charing Cross",
      "Covent Garden Market",
      "Somerset House",
      "Royal Opera House",
      "Cleopatra's Needle",
      "Royal Festival Hall",
      "St Martin-in-the-Fields",
      "London Transport Museum",
      "Embankment",
    ],
  },
  "london-soho": {
    id: "london-soho",
    name: "Soho & Piccadilly",
    bbox: { south: 51.5055, west: -0.1399, north: 51.5135, east: -0.1259 },
    expectWater: false,
    verticalScale: 3,
    driveSide: "left",
    featuredLandmarks: [
      "Trafalgar Square",
      "National Gallery",
      "Charing Cross",
      "Leicester Square",
      "Piccadilly Circus",
      "St Martin-in-the-Fields",
      "Chinatown",
    ],
  },
};
