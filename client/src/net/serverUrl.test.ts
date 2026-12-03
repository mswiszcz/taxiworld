import { describe, expect, it } from "vitest";
import { socketUrlFor, withServer } from "./serverUrl.ts";

const page = { protocol: "https:", host: "game.example.com" };

describe("withServer", () => {
  describe("with an empty base", () => {
    it("keeps the root path", () => {
      expect(withServer("", "/api/me")).toBe("/api/me");
    });
  });

  describe("with a base origin", () => {
    it("prefixes the path", () => {
      expect(withServer("https://play.example.com", "/api/me")).toBe(
        "https://play.example.com/api/me",
      );
    });

    it("drops a trailing slash", () => {
      expect(withServer("https://play.example.com/", "/api/me")).toBe(
        "https://play.example.com/api/me",
      );
    });
  });
});

describe("socketUrlFor", () => {
  describe("with an empty base", () => {
    it("uses the page host over wss", () => {
      expect(socketUrlFor("", page, "/ws")).toBe("wss://game.example.com/ws");
    });

    it("uses ws for an http page", () => {
      expect(socketUrlFor("", { protocol: "http:", host: "localhost:5173" }, "/ws")).toBe(
        "ws://localhost:5173/ws",
      );
    });
  });

  describe("with a base origin", () => {
    it("maps https to wss", () => {
      expect(socketUrlFor("https://play.example.com/", page, "/ws")).toBe(
        "wss://play.example.com/ws",
      );
    });

    it("maps http to ws", () => {
      expect(socketUrlFor("http://localhost:3000", page, "/ws")).toBe("ws://localhost:3000/ws");
    });

    it("keeps the query of the path", () => {
      expect(socketUrlFor("http://localhost:3000", page, "/ws?party=K7QX")).toBe(
        "ws://localhost:3000/ws?party=K7QX",
      );
    });
  });
});
