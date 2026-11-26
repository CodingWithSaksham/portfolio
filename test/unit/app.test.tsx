import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { App } from "../../src/App";

const html = document.documentElement;
const setUrl = (search = "", hash = "") => {
  // happy-dom's history.replaceState does not update location, so set the URL directly.
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(
    `http://localhost/${search}${hash}`,
  );
};

beforeEach(() => {
  localStorage.clear();
  setUrl();
});
afterEach(() => {
  cleanup();
  setUrl();
});

const go = (hash: string) =>
  act(() => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

test("nav link opens the panel and sets scene state", () => {
  setUrl("?tier=none");
  render(<App />);
  expect(html.dataset.sceneState).toBe("home");
  const link = screen.getByRole("link", { name: "SERVICES" });
  expect(link.getAttribute("href")).toBe("#services");
  go("#services");
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(html.dataset.sceneState).toBe("warp");
  go("#portfolio");
  expect(html.dataset.sceneState).toBe("dive");
});

test("Esc and the close button return home", () => {
  setUrl("?tier=none", "#services");
  render(<App />);
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(location.hash).toBe("");
  go("");
  expect(screen.queryByRole("dialog")).toBeNull();
  go("#clients");
  fireEvent.click(screen.getByRole("button", { name: /close/i }));
  go("");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(html.dataset.sceneState).toBe("home");
});

test("particles toggle flips, persists, and only hides the star layer", () => {
  setUrl("?tier=still");
  render(<App />);
  const canvas = document.querySelector("canvas");
  expect(canvas).not.toBeNull();
  const btn = screen.getByRole("button", { name: "Particles" });
  expect(btn.getAttribute("aria-pressed")).toBe("true");
  expect(html.dataset.particles).toBe("on");
  expect(window.__scene.particles).toBe(true);
  fireEvent.click(btn);
  expect(btn.getAttribute("aria-pressed")).toBe("false");
  expect(localStorage.getItem("particles")).toBe("off");
  expect(html.dataset.particles).toBe("off");
  expect(window.__scene.particles).toBe(false);
  expect(html.dataset.sceneTier).toBe("still");
  expect(document.querySelector("canvas")).toBe(canvas); // same scene, not recreated
  fireEvent.click(btn);
  expect(window.__scene.particles).toBe(true);
  expect(html.dataset.particles).toBe("on");
});

test("with tier none the toggle is disabled", () => {
  setUrl("?tier=none");
  render(<App />);
  const btn = screen.getByRole("button", { name: "Particles" });
  expect(btn.getAttribute("aria-disabled")).toBe("true");
  expect(btn.getAttribute("title")).toBe("Needs WebGL");
  fireEvent.click(btn);
  expect(btn.getAttribute("aria-pressed")).toBe("false");
  expect(localStorage.getItem("particles")).toBeNull();
});

test("toggle works when localStorage throws", () => {
  setUrl("?tier=still");
  const g = Storage.prototype.getItem;
  const s = Storage.prototype.setItem;
  Storage.prototype.getItem = () => {
    throw new Error("blocked");
  };
  Storage.prototype.setItem = () => {
    throw new Error("blocked");
  };
  try {
    render(<App />);
    const btn = screen.getByRole("button", { name: "Particles" });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(html.dataset.particles).toBe("off");
  } finally {
    Storage.prototype.getItem = g;
    Storage.prototype.setItem = s;
  }
});

test("?tier=none renders no canvas but all panel content", () => {
  setUrl("?tier=none", "#clients");
  render(<App />);
  expect(document.querySelector("canvas")).toBeNull();
  expect(html.dataset.sceneTier).toBe("none");
  expect(html.style.getPropertyValue("--still")).toContain("blackhole-still");
  expect(screen.getByRole("heading", { name: /work with me/i })).toBeTruthy();
  expect(screen.getByText(/Maruti Suzuki/)).toBeTruthy();
  go("#services");
  expect(screen.getByText(/Terraform/)).toBeTruthy();
});

test("stored particles off keeps the scene and starts with the layer hidden", () => {
  localStorage.setItem("particles", "off");
  setUrl("?tier=still");
  render(<App />);
  expect(html.dataset.sceneTier).toBe("still");
  expect(html.dataset.particles).toBe("off");
  expect(window.__scene.particles).toBe(false);
  expect(document.querySelector("canvas")).not.toBeNull();
});

test("portfolio panel shows My role and credit", () => {
  setUrl("?tier=none", "#portfolio");
  render(<App />);
  expect(screen.getByText(/My role/i)).toBeTruthy();
  expect(screen.getByText(/Built with Saksham Mishra and Kunsh/)).toBeTruthy();
});

test("panel heading takes focus on open", () => {
  setUrl("?tier=none");
  render(<App />);
  go("#services");
  expect(document.activeElement?.tagName).toBe("H2");
});

test("no text contains SLX", () => {
  setUrl("?tier=none");
  const { container } = render(<App />);
  for (const h of ["#services", "#portfolio", "#clients"]) {
    go(h);
    expect(container.textContent).not.toMatch(/SLX/i);
  }
});

test("closing a panel restores focus to the opener", () => {
  setUrl("?tier=none");
  render(<App />);
  const link = screen.getByRole("link", { name: "SERVICES" });
  link.focus();
  go("#services");
  expect(document.activeElement?.tagName).toBe("H2");
  go("");
  expect(document.activeElement).toBe(link);
});

test("contacts are links; repo is a link only when it is not a TODO", () => {
  setUrl("?tier=none", "#clients");
  render(<App />);
  expect(screen.getByRole("link", { name: /TODO: email/ }).getAttribute("href")).toBe("mailto:TODO@example.com");
  expect(screen.getByRole("link", { name: /TODO: GitHub/ }).getAttribute("href")).toBe("https://github.com/TODO");
  go("#portfolio");
  expect(screen.queryByRole("link", { name: "TODO" })).toBeNull();
  expect(screen.getByText(/Repo: TODO/)).toBeTruthy();
});

test("hero makes no client claim", () => {
  setUrl("?tier=none");
  render(<App />);
  expect(document.body.textContent).not.toMatch(/for startups/);
});
