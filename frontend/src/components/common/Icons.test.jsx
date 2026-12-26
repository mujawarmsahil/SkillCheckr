import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Icon } from "./Icons";

// An unknown name silently falls back to a plain circle, so check every name the app uses.
it("has a drawing for every icon the app uses", () => {
  const source = readdirSync("src", { recursive: true })
    .filter((file) => file.endsWith(".jsx") && !file.endsWith(".test.jsx"))
    .map((file) => readFileSync(join("src", file), "utf8"))
    .join("\n");
  const names = new Set();
  for (const [, name] of source.matchAll(/<Icon\s+name="([^"]+)"|\bicon(?:Name)?(?::| =) "([^"]+)"/g)
    .map((match) => [null, match[1] || match[2]])) names.add(name);
  for (const [, expression] of source.matchAll(/<Icon\s+name=\{([^}]*\?[^}]*)\}/g)) {
    for (const [, name] of expression.matchAll(/[?:]\s*"([^"]+)"/g)) names.add(name);
  }

  const draw = (name) => render(<Icon name={name} />).container.innerHTML;
  const fallback = draw("no-such-icon");
  expect(names.size).toBeGreaterThan(20);
  expect([...names].filter((name) => draw(name) === fallback)).toEqual([]);
});
