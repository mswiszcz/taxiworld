import type { SafeArea } from "../render/showroomShots.ts";

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function layoutBox(root: HTMLElement, element: HTMLElement): Box | undefined {
  if (element.offsetWidth === 0 || element.offsetHeight === 0) return undefined;
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = element;
  while (node && node !== root) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight };
}

function fraction(value: number, total: number): number {
  return Math.round(Math.min(1, Math.max(0, value / total)) * 100) / 100;
}

export function safeInsets(
  root: HTMLElement,
  regions: readonly (HTMLElement | null | undefined)[],
): SafeArea {
  const width = root.clientWidth;
  const height = root.clientHeight;
  const boxes = regions
    .filter((region): region is HTMLElement => Boolean(region))
    .map((region) => layoutBox(root, region))
    .filter((box) => box !== undefined);
  const tops = boxes.filter((box) => box.top < height * 0.2 && box.bottom < height * 0.4);
  const rest = boxes.filter((box) => !tops.includes(box));
  const lefts = rest.filter((box) => box.right <= width / 2 && box.top < height * 0.7);
  const rights = rest.filter((box) => box.left >= width / 2 && box.top < height * 0.7);
  const bottoms = rest.filter((box) => !lefts.includes(box) && !rights.includes(box));
  return {
    left: fraction(Math.max(0, ...lefts.map((box) => box.right)), width),
    right: fraction(width - Math.min(width, ...rights.map((box) => box.left)), width),
    top: fraction(Math.max(0, ...tops.map((box) => box.bottom)), height),
    bottom: fraction(height - Math.min(height, ...bottoms.map((box) => box.top)), height),
  };
}
