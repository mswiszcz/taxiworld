import { BAD_WORDS, WHOLE_WORD_ONLY } from "./badWords.ts";

export const OFFENSIVE_NAME_ERROR = "Pick a different name.";

const LEET: Record<string, string> = {
  "0": "o",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
  "+": "t",
};
const ONE_AS = ["i", "l"] as const;

function lettersOf(text: string, one: string): string {
  return [...text.toLowerCase()]
    .map((char) => (char === "1" ? one : (LEET[char] ?? char)))
    .join("")
    .replace(/[^a-z]/g, "");
}

function stretchable(word: string): string {
  return word.replace(/(.)\1*/g, (run, letter: string) =>
    run.length === 1 ? `${letter}(?:${letter}{2,})?` : `${letter}{${run.length},}`,
  );
}

function alternation(words: Iterable<string>, plural = ""): string {
  return [...new Set(words)]
    .map((word) => stretchable(word) + (word.endsWith("s") ? "" : plural))
    .join("|");
}

const wholeWords = new Set(WHOLE_WORD_ONLY);
const embedded = new RegExp(
  alternation(
    BAD_WORDS.map((word) => lettersOf(word, "i")).filter((word) => !wholeWords.has(word)),
  ),
);
const standalone = new RegExp(`^(?:${alternation(wholeWords, "s?")})$`);

function tokensOf(name: string): string[] {
  return [name, ...name.split(/[^A-Za-z0-9@$!+]+|(?<=[a-z])(?=[A-Z])/)];
}

export function isOffensiveName(name: string): boolean {
  return ONE_AS.some(
    (one) =>
      embedded.test(lettersOf(name, one)) ||
      tokensOf(name).some((token) => standalone.test(lettersOf(token, one))),
  );
}
