import { CAR_IDS, CARS, ownsCar, type CarId, type ShopState } from "@taxiworld/shared";

export interface CabOption {
  car: CarId;
  name: string;
  owned: boolean;
  price: number;
}

export interface CabPickerView {
  options: CabOption[];
  selected: CarId;
  driving: CarId;
  driveLabel: string;
}

const DRIVE_LABEL = "Drive";

function ownedCars(shop: ShopState | null): ReadonlySet<string> {
  return new Set(shop?.owned ?? []);
}

export function settledCar(stored: CarId, shop: ShopState | null): CarId {
  return ownsCar(ownedCars(shop), stored) ? stored : CAR_IDS[0];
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
  const driving = settledCar(input.driving, input.shop);
  return {
    options,
    selected: input.selected,
    driving,
    driveLabel:
      input.selected === driving ? DRIVE_LABEL : `${DRIVE_LABEL} the ${CARS[driving].name}`,
  };
}
