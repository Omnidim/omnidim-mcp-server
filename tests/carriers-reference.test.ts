import { describe, it, expect } from "vitest";
import { RESOURCE_URIS, getResourceText } from "../src/procedures.js";

describe("the carriers reference", () => {
  it("is registered", () => {
    expect(RESOURCE_URIS).toContain("omnidim://reference/carriers");
  });

  it("names every carrier an agent can be asked to buy from", () => {
    const text = getResourceText("omnidim://reference/carriers") ?? "";
    for (const value of ["carrier-1", "carrier-2-new", "carrier-us"]) {
      expect(text, `missing ${value}`).toContain(value);
    }
  });

  it("is pointed at from the routing guide", () => {
    expect(getResourceText("omnidim://guide/routing")).toContain(
      "omnidim://reference/carriers",
    );
  });
});
