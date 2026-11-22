import { describe, expect, it } from "vitest";
import {
  CONFIRMED_HOLD_SECONDS,
  CONFIRM_SECONDS,
  CoinPrediction,
  RETRY_SECONDS,
  coinKey,
  splitCoinKey,
} from "./coinPrediction.ts";

const KEY = coinKey(12, 3);
const present = () => true;
const gone = () => false;

describe("coinKey", () => {
  it("splits back into site and coin", () => {
    expect(splitCoinKey(coinKey(375, 8))).toEqual([375, 8]);
  });
});

describe("CoinPrediction", () => {
  it("hides a predicted coin at once", () => {
    const prediction = new CoinPrediction();
    expect(prediction.predict(KEY, 0)).toBe(true);
    expect(prediction.hidden(KEY)).toBe(true);
  });

  it("predicts each coin once", () => {
    const prediction = new CoinPrediction();
    prediction.predict(KEY, 0);
    expect(prediction.predict(KEY, 0.1)).toBe(false);
  });

  describe("when the server confirms", () => {
    it("reports the coin as already shown", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      expect(prediction.confirm(KEY, 0.1)).toBe(true);
    });

    it("stays hidden past the confirm window", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      prediction.confirm(KEY, 0.1);
      expect(prediction.reconcile(present, CONFIRM_SECONDS + 0.1)).toEqual([]);
      expect(prediction.hidden(KEY)).toBe(true);
    });

    it("lets go once the snapshot drops it", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      prediction.confirm(KEY, 0.1);
      prediction.reconcile(gone, 0.2);
      expect(prediction.hidden(KEY)).toBe(false);
    });

    it("lets go after the hold expires", () => {
      const prediction = new CoinPrediction();
      prediction.confirm(KEY, 0);
      prediction.reconcile(present, CONFIRMED_HOLD_SECONDS + 0.1);
      expect(prediction.hidden(KEY)).toBe(false);
    });
  });

  describe("without a prediction", () => {
    it("hides a confirmed coin and asks for effects", () => {
      const prediction = new CoinPrediction();
      expect(prediction.confirm(KEY, 0)).toBe(false);
      expect(prediction.hidden(KEY)).toBe(true);
    });
  });

  describe("without confirmation", () => {
    it("keeps hiding within 0.5 s", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      expect(prediction.reconcile(present, CONFIRM_SECONDS - 0.1)).toEqual([]);
      expect(prediction.hidden(KEY)).toBe(true);
    });

    it("restores the coin after 0.5 s", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      expect(prediction.reconcile(present, CONFIRM_SECONDS + 0.1)).toEqual([KEY]);
      expect(prediction.hidden(KEY)).toBe(false);
    });

    it("waits 1 s before guessing again", () => {
      const prediction = new CoinPrediction();
      prediction.predict(KEY, 0);
      const restoredAt = CONFIRM_SECONDS + 0.1;
      prediction.reconcile(present, restoredAt);
      expect(prediction.predict(KEY, restoredAt + RETRY_SECONDS - 0.1)).toBe(false);
      prediction.reconcile(present, restoredAt + RETRY_SECONDS);
      expect(prediction.predict(KEY, restoredAt + RETRY_SECONDS)).toBe(true);
    });
  });

  it("forgets everything on clear", () => {
    const prediction = new CoinPrediction();
    prediction.predict(KEY, 0);
    prediction.clear();
    expect(prediction.hidden(KEY)).toBe(false);
  });
});
