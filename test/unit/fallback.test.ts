import { expect, test } from "bun:test";

const css = await Bun.file("src/index.css").text();
const rule = (sel: string) => css.slice(css.indexOf(sel)).match(/\{([^}]*)\}/)?.[1] ?? "";

test("the prebaked still is committed and light", async () => {
  const f = Bun.file("src/assets/blackhole-still.webp");
  expect(await f.exists()).toBe(true);
  expect(f.size).toBeLessThanOrEqual(400 * 1024);
});

test("tier none and the unforced software renderer both show the still", () => {
  expect(css).toContain('html[data-scene-tier="none"]');
  expect(css).toContain('html[data-scene-still="prebaked"]');
  const r = rule('html[data-scene-still="prebaked"]');
  expect(r).toContain("blackhole-still.webp");
  expect(r).toContain("cover");
  expect(r).toContain("74% 31%");
});

test("portrait and phones re-aim the still at 70% 30%", () => {
  expect(css).toMatch(/@media \(max-width: 768px\), \(orientation: portrait\)[^{]*\{[^@]*70% 30%/);
});
