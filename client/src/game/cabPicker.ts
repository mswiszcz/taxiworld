import { CAR_IDS, CARS, ownsCar, type CarId, type ShopState } from "@taxiworld/shared";

export interface CabOption {
  car: CarId;
  name: string;
  owned: boolean;
  price: number;
}

export type BuyRow =
  null | { kind: "buy"; car: CarId; label: string } | { kind: "short"; label: string };

export interface CabPickerView {
  options: CabOption[];
  selected: CarId;
  driving: CarId;
  buyRow: BuyRow;
  driveLabel: string;
}

const DRIVE_LABEL = "Drive";

function ownedCars(shop: ShopState | null): ReadonlySet<string> {
  return new Set(shop?.owned ?? []);
}

export function settledCar(stored: CarId, shop: ShopState | null): CarId {
  return ownsCar(ownedCars(shop), stored) ? stored : CAR_IDS[0];
}

function buyRow(option: CabOption, balance: number): BuyRow {
  if (option.owned) return null;
  if (balance >= option.price) {
    return { kind: "buy", car: option.car, label: `Buy · ${option.price}` };
  }
  return { kind: "short", label: `Need ${option.price - balance} more Cab Coins` };
}

export function cabPickerView(input: {
  selected: CarId;
  driving: CarId;
  shop: ShopState | null;
}): CabPickerView {
  const owned = ownedCars(input.shop);
  const options = CAR_IDS.map((car) => ({
    car,
    name: CARS[car].name,
    owned: ownsCar(owned, car),
    price: CARS[car].price,
  }));
  const shown = options.find((option) => option.car === input.selected)!;
  const driving = settledCar(input.driving, input.shop);
  return {
    options,
    selected: input.selected,
    driving,
    buyRow: buyRow(shown, input.shop?.balance ?? 0),
    driveLabel: shown.owned ? DRIVE_LABEL : `${DRIVE_LABEL} the ${CARS[driving].name}`,
  };
}
