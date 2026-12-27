import { describe, expect, it } from "vitest";
import { makeColorRound, shuffleNumbers, swapNumbers, type Difficulty } from "./arena-training";

describe("Arena training", () => {
  it.each<Difficulty>(["easy", "medium", "hard"])("generates solvable %s color patterns with at least two full repeats", difficulty => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const round = makeColorRound(difficulty);
      expect(round.sequence.length).toBeGreaterThanOrEqual(round.period * 2);
      expect(round.sequence.some(color => color.id === "red")).toBe(true);
      expect(round.options).toContain(round.answer);
      round.sequence.slice(round.period).forEach((color, index) => expect(color).toEqual(round.sequence[index]));
      expect(round.answer).toEqual(round.sequence[round.sequence.length - round.period]);
      expect(round.options.length).toBe(difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4);
    }
  });

  it("always starts with an unsolved permutation of 1 through 10", () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const numbers = shuffleNumbers();
      expect([...numbers].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(numbers.some((number, index) => number !== index + 1)).toBe(true);
    }
  });

  it("supports solving a shuffled board by swaps without modifying undo history", () => {
    let numbers = shuffleNumbers();
    const original = [...numbers];
    const history = [numbers];
    for (let index = 0; index < 10; index++) numbers = swapNumbers(numbers, index, numbers.indexOf(index + 1));
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(history[0]).toEqual(original);
  });
});
