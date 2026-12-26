import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Authentication from "../components/auth/Authentication";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";

const sources = readdirSync("src", { recursive: true })
  .filter((file) => file.endsWith(".jsx") && !file.endsWith(".test.jsx"))
  .map((file) => ({ file, text: readFileSync(join("src", file), "utf8") }));

describe("accessibility", () => {
  it("gives the login page a main landmark, a top heading and a labelled password toggle", () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <Authentication />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
  });

  // White on orange-500/600 or emerald-500/600 is below the 4.5:1 contrast minimum.
  it("does not put white text on a light orange or green background", () => {
    const tooLight = sources.flatMap(({ file, text }) =>
      (text.match(/"[^"\n]*"/g) || [])
        .filter((classes) => /\btext-white\b/.test(classes))
        .filter((classes) => /(?<![\w:-])bg-(orange|emerald)-[56]00(?![/\d])/.test(classes))
        .map((classes) => `${file}: ${classes}`),
    );
    expect(tooLight).toEqual([]);
  });
});
