export const BALL_COLORS = [
  { id: "red", name: "红色", hex: "#ed625d" },
  { id: "blue", name: "蓝色", hex: "#6395e9" },
  { id: "yellow", name: "黄色", hex: "#edba43" },
  { id: "green", name: "绿色", hex: "#65b695" }
] as const;

export type Difficulty = "easy" | "medium" | "hard";
export type BallColor = typeof BALL_COLORS[number];
const pick = (length: number) => Math.floor(Math.random() * length);

export function makeColorRound(difficulty: Difficulty) {
  const options = BALL_COLORS.slice(0, difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4);
  // Keep red in each pattern; vary the remaining colors and the starting point.
  const others = [...options.slice(1)].sort(() => Math.random() - .5);
  const palette = [options[0], ...others];
  const templates = difficulty === "easy" ? [[0, 1]]
    : difficulty === "medium" ? [[0, 0, 1], [0, 1, 1], [0, 1, 2]]
    : [[0, 1, 0, 2], [0, 0, 1, 1], [0, 1, 2, 3], [0, 1, 2, 1]];
  const pattern = templates[pick(templates.length)].map(index => palette[index]);
  const offset = pick(pattern.length);
  const visibleCount = pattern.length * 2 + pick(pattern.length);
  const sequence = Array.from({ length: visibleCount }, (_, index) => pattern[(index + offset) % pattern.length]);
  return { sequence, answer: pattern[(visibleCount + offset) % pattern.length], options, period: pattern.length };
}

export function shuffleNumbers() {
  const numbers = Array.from({ length: 10 }, (_, index) => index + 1);
  for (let index = numbers.length - 1; index > 0; index--) {
    const other = pick(index + 1);
    [numbers[index], numbers[other]] = [numbers[other], numbers[index]];
  }
  if (numbers.every((number, index) => number === index + 1)) [numbers[0], numbers[1]] = [numbers[1], numbers[0]];
  return numbers;
}

export function swapNumbers(numbers: number[], first: number, second: number) {
  const next = [...numbers];
  [next[first], next[second]] = [next[second], next[first]];
  return next;
}
