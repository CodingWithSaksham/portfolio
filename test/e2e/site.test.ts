import { afterAll, beforeAll, expect, test } from "bun:test";
import { Builder, By, Key, logging, until, type WebDriver } from "selenium-webdriver";
import chrome from "selenium-webdriver/chrome";

let driver: WebDriver;
let server: ReturnType<typeof Bun.serve>;
let base = "";

beforeAll(async () => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const p = new URL(req.url).pathname;
      const file = Bun.file(`dist${p === "/" ? "/index.html" : p}`);
      return (await file.exists()) ? new Response(file) : new Response("not found", { status: 404 });
    },
  });
  base = `http://localhost:${server.port}`;
  const prefs = new logging.Preferences();
  prefs.setLevel(logging.Type.BROWSER, logging.Level.SEVERE);
  const options = new chrome.Options();
  options.addArguments("--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1280,800");
  options.setChromeBinaryPath("/usr/bin/chromium");
  options.setLoggingPrefs(prefs);
  driver = await new Builder()
    .forBrowser("chrome")
    .setChromeOptions(options)
    .setChromeService(new chrome.ServiceBuilder("/usr/bin/chromedriver"))
    .build();
});

afterAll(async () => {
  await driver?.quit();
  server?.stop(true);
});

const scene = <T>(expr: string) => driver.executeScript<T>(`return window.__scene && ${expr}`);
const frame = async () => Number((await scene<number>("window.__scene.frame")) ?? 0);
const html = (attr: string) => driver.executeScript<string | null>(`return document.documentElement.getAttribute("${attr}")`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(query: string, hash = "") {
  // SwiftShader traces every high-tier frame on the CPU; a smaller (still desktop-layout) window keeps those
  // frames under the renderer's 10 s message timeout when the machine is loaded. Other tiers keep 1280x800.
  const [width, height] = query.includes("tier=high") ? [960, 600] : [1280, 800];
  await driver.manage().window().setRect({ width, height });
  await driver.get("about:blank");
  await driver.get(`${base}/${query}${hash}`);
  await driver.executeScript("try{localStorage.clear()}catch(e){}");
  await driver.get(`${base}/${query}${hash}`);
  await driver.wait(until.elementLocated(By.css("h1, [role=dialog]")), 15000);
}
const runningFrames = async () => {
  await driver.wait(async () => (await frame()) > 2, 20000, "scene never rendered frames");
};

test("high tier: frames advance and canvas content changes", async () => {
  await open("?tier=high");
  await runningFrames();
  const f0 = await frame();
  const shot1 = await driver.findElement(By.css("canvas")).takeScreenshot();
  await sleep(500);
  const shot2 = await driver.findElement(By.css("canvas")).takeScreenshot();
  await sleep(500);
  expect(await frame()).toBeGreaterThan(f0);
  expect(shot1).not.toBe(shot2);
});

test("low tier: frames advance", async () => {
  await open("?tier=low");
  await runningFrames();
  const f0 = await frame();
  await sleep(700);
  expect(await frame()).toBeGreaterThan(f0);
});

const flows = [
  { link: "SERVICES", state: "warp", heading: "Services", extra: "" },
  { link: "CLIENTS", state: "warp", heading: "Clients", extra: "" },
  { link: "PORTFOLIO", state: "dive", heading: "Portfolio", extra: "My role" },
];
// setState sets progress=0 synchronously, so only a strictly intermediate sample proves the tween ran
const SAMPLER = `window.__mid = false; (function s(){ var p = window.__scene.progress; if (p > 0 && p < 1) window.__mid = true; requestAnimationFrame(s); })();`;
for (const tier of ["high", "low"]) for (const f of flows) {
  test(`transition (${tier}): ${f.link} -> ${f.state}, panel shown`, async () => {
    await open(`?tier=${tier}`);
    await runningFrames();
    await driver.executeScript(SAMPLER);
    await driver.findElement(By.linkText(f.link)).click();
    await driver.wait(async () => (await html("data-scene-state")) === f.state, 5000);
    await driver.wait(async () => (await scene<number>("window.__scene.progress")) === 1, 15000, "progress never reached 1");
    expect(await driver.executeScript("return window.__mid")).toBe(true);
    const panel = await driver.wait(until.elementLocated(By.css("[role=dialog]")), 5000);
    await driver.wait(until.elementIsVisible(panel), 10000);
    expect(await panel.findElement(By.css("h2")).getText()).toBe(f.heading);
    if (f.extra) expect((await panel.getText()).toLowerCase()).toContain(f.extra.toLowerCase());
  });
}

test("Esc and browser back return home", async () => {
  await open("?tier=high");
  await runningFrames();
  await driver.findElement(By.linkText("SERVICES")).click();
  const panel = await driver.wait(until.elementLocated(By.css("[role=dialog]")), 5000);
  await driver.wait(until.elementIsVisible(panel), 10000);
  await driver.findElement(By.css("body")).sendKeys(Key.ESCAPE);
  await driver.wait(async () => (await html("data-scene-state")) === "home", 5000);
  await driver.wait(async () => (await driver.findElements(By.css("[role=dialog]"))).length === 0, 5000);
  await driver.wait(async () => (await scene<number>("window.__scene.progress")) === 1, 15000);

  await driver.findElement(By.linkText("SERVICES")).click();
  await driver.wait(async () => (await html("data-scene-state")) === "warp", 5000);
  await driver.navigate().back();
  await driver.wait(async () => (await html("data-scene-state")) === "home", 5000);
  await driver.wait(async () => (await scene<number>("window.__scene.progress")) === 1, 15000);
});

const bodyBg = () => driver.executeScript<string>("return getComputedStyle(document.body).backgroundImage");
const traced = async () => Number((await scene<number>("window.__scene.traced")) ?? 0);

for (const tier of ["low", "still"]) {
  test(`${tier} tier: the still frame is ray traced exactly once`, async () => {
    await open(`?tier=${tier}`);
    await driver.wait(async () => (await traced()) >= 1, 90000, "still frame never finished");
    await sleep(1000);
    expect(await traced()).toBe(1);
  });
}

test("unforced on a software renderer: prebaked still, no ray tracing", async () => {
  await open("");
  await runningFrames();
  await sleep(1000);
  expect(await html("data-scene-still")).toBe("prebaked");
  expect(await traced()).toBe(0);
  expect(await bodyBg()).toContain("blackhole-still");
});

test("?tier=none shows the prebaked still behind the page", async () => {
  await open("?tier=none");
  expect(await bodyBg()).toContain("blackhole-still");
});

test("high tier keeps ray tracing", async () => {
  await open("?tier=high");
  await driver.wait(async () => (await traced()) > 2, 20000, "never traced");
  const t0 = await traced();
  await sleep(1000);
  expect(await traced()).toBeGreaterThan(t0);
  // the prebaked still is only fetched by pages that show it
  const webp = await driver.executeScript<string[]>(
    `return performance.getEntriesByType("resource").map(e=>e.name).filter(n=>/\\.webp/.test(n))`,
  );
  expect(webp).toEqual([]);
});

test("still tier: no continuous rendering, panels still open", async () => {
  await open("?tier=still");
  await driver.wait(async () => (await traced()) >= 1, 90000); // frames run until the progressive still frame is done
  await sleep(1000); // let load/resize re-renders settle
  const f0 = await frame();
  await sleep(1000);
  expect(await frame()).toBe(f0);
  await driver.executeScript(SAMPLER);
  await driver.findElement(By.linkText("SERVICES")).click();
  const panel = await driver.wait(until.elementLocated(By.css("[role=dialog]")), 5000);
  await driver.wait(until.elementIsVisible(panel), 10000);
  expect(await panel.findElement(By.css("h2")).getText()).toBe("Services");
  expect(await scene<number>("window.__scene.progress")).toBe(1);
  expect(await driver.executeScript("return window.__mid")).toBe(false); // no tween on still
});

const toggle = () => driver.findElement(By.css("button.toggle"));

test("particles toggle hides interactive stars only, persists", async () => {
  await open("?tier=high");
  await runningFrames();
  const tier = await html("data-scene-tier");
  await (await toggle()).click();
  await driver.wait(async () => (await html("data-particles")) === "off", 5000);
  expect((await driver.findElements(By.css("canvas"))).length).toBe(1);
  await driver.wait(async () => (await scene<boolean>("window.__scene.particles")) === false, 5000);
  expect(await html("data-scene-tier")).toBe(tier);

  await driver.navigate().refresh();
  await runningFrames();
  expect(await html("data-particles")).toBe("off");
  expect(await scene<boolean>("window.__scene.particles")).toBe(false);

  await (await toggle()).click();
  await driver.wait(async () => (await scene<boolean>("window.__scene.particles")) === true, 5000);
  expect(await html("data-particles")).toBe("on");
});

test("particles toggle is aria-disabled with tier none", async () => {
  await open("?tier=none");
  expect(await (await toggle()).getAttribute("aria-disabled")).toBe("true");
});

test("pointer movement over canvas keeps rendering without console errors", async () => {
  await open("?tier=high");
  await runningFrames();
  await driver.manage().logs().get(logging.Type.BROWSER); // drain earlier entries
  const f0 = await frame();
  const [w, h] = await driver.executeScript<[number, number]>("return [innerWidth, innerHeight]");
  const at = (fx: number, fy: number) => ({ x: Math.round(w * fx), y: Math.round(h * fy) }); // inside the viewport
  await driver
    .actions({ async: true })
    .move(at(0.2, 0.3))
    .move(at(0.6, 0.6))
    .move(at(0.9, 0.4))
    .move(at(0.4, 0.85))
    .perform();
  await sleep(500);
  expect(await frame()).toBeGreaterThan(f0);
  const errors = (await driver.manage().logs().get(logging.Type.BROWSER)).filter((e) => !/favicon/i.test(e.message));
  expect(errors.map((e) => e.message)).toEqual([]);
});

test("tier none: hero and services panel readable", async () => {
  await open("?tier=none");
  expect(await driver.findElement(By.css("h1")).isDisplayed()).toBe(true);
  await driver.findElement(By.linkText("SERVICES")).click();
  const panel = await driver.wait(until.elementLocated(By.css("[role=dialog]")), 5000);
  await driver.wait(until.elementIsVisible(panel), 10000);
  expect(await panel.getText()).toContain("Services");
});
