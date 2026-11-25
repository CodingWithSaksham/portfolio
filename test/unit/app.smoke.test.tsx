import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { App } from "../../src/App";

afterEach(cleanup);

test("renders the portfolio heading", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "Portfolio" })).toBeTruthy();
});
