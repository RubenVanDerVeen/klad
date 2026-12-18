import { describe, expect, it } from "vitest";
import { clampZoom, DEFAULT_SETTINGS, parseAiSettings, parseSettings } from "../settings";

describe("settings", () => {
  it("null/corrupt/partial input falls back to defaults", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"zoom":150}')).toEqual({ ...DEFAULT_SETTINGS, zoom: 150 });
  });

  it("ignores junk keys and wrong types", () => {
    expect(parseSettings('{"zoom":"big","evil":1}')).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps zoom to 10-500", () => {
    expect(clampZoom(5)).toBe(10);
    expect(clampZoom(100)).toBe(100);
    expect(clampZoom(9000)).toBe(500);
  });

  it("defaults theme to light", () => {
    expect(DEFAULT_SETTINGS.theme).toBe("light");
    expect(parseSettings(null).theme).toBe("light");
  });

  it("accepts theme: 'dark'", () => {
    expect(parseSettings('{"theme":"dark"}').theme).toBe("dark");
  });

  it("rejects wrong-typed theme values", () => {
    expect(parseSettings('{"theme":123}').theme).toBe("light");
    expect(parseSettings('{"theme":null}').theme).toBe("light");
    expect(parseSettings('{"theme":true}').theme).toBe("light");
  });

  it("accepts built-in and arbitrary custom theme ids", () => {
    expect(parseSettings('{"theme":"gruvbox-dark"}').theme).toBe("gruvbox-dark");
    expect(parseSettings('{"theme":"My Theme"}').theme).toBe("My Theme");
  });

  it("trims the theme id", () => {
    expect(parseSettings('{"theme":" my-theme "}').theme).toBe("my-theme");
  });

  it("falls back to light for empty, oversized, or non-string theme", () => {
    expect(parseSettings('{"theme":""}').theme).toBe("light");
    expect(parseSettings(`{"theme":"${"x".repeat(61)}"}`).theme).toBe("light");
    expect(parseSettings('{"theme":42}').theme).toBe("light");
  });

  it("preserves the theme through a round-trip", () => {
    const s = parseSettings('{"theme":"solarized-light"}');
    expect(parseSettings(JSON.stringify(s)).theme).toBe("solarized-light");
  });
});

describe("previewZoom setting", () => {
  it("defaults to 0 (fit width)", () => {
    expect(parseSettings("{}").previewZoom).toBe(0);
  });

  it("accepts explicit values", () => {
    expect(parseSettings('{"previewZoom":130}').previewZoom).toBe(130);
  });

  it("clamps out-of-range values", () => {
    expect(parseSettings('{"previewZoom":9999}').previewZoom).toBe(500);
    expect(parseSettings('{"previewZoom":1}').previewZoom).toBe(10);
  });

  it("rejects non-numeric values", () => {
    expect(parseSettings('{"previewZoom":"130"}').previewZoom).toBe(0);
  });
});

describe("ai settings", () => {
  it("defaults when ai is absent (legacy settings)", () => {
    const s = parseSettings(JSON.stringify({ wrap: true, zoom: 1, theme: "x" }));
    expect(s.ai.provider).toBe("openai");
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1");
    expect(s.ai.openai.apiKey).toBe("");
    expect(s.ai.openai.model).toBe("");
    expect(s.ai.anthropic.baseUrl).toBe("https://api.anthropic.com");
  });

  it("keeps a valid anthropic config and trims fields", () => {
    const s = parseSettings(JSON.stringify({
      ai: { provider: "anthropic", anthropic: { baseUrl: " http://localhost:1234/v1 ", apiKey: " k ", model: " claude-x " } },
    }));
    expect(s.ai.provider).toBe("anthropic");
    expect(s.ai.anthropic.baseUrl).toBe("http://localhost:1234/v1");
    expect(s.ai.anthropic.apiKey).toBe("k");
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1"); // untouched default
  });

  it("falls back to openai for an unknown provider value", () => {
    const s = parseSettings(JSON.stringify({ ai: { provider: "gpt4all" } }));
    expect(s.ai.provider).toBe("openai");
  });

  it("clamps overlong strings", () => {
    const s = parseSettings(JSON.stringify({
      ai: { provider: "openai", openai: { baseUrl: "x".repeat(300), apiKey: "k".repeat(500), model: "m".repeat(200) } },
    }));
    expect(s.ai.openai.baseUrl.length).toBe(200);
    expect(s.ai.openai.apiKey.length).toBe(400);
    expect(s.ai.openai.model.length).toBe(100);
  });

  it("non-object ai falls back to defaults", () => {
    const s = parseSettings(JSON.stringify({ ai: "yes" }));
    expect(s.ai.provider).toBe("openai");
  });

  it("parseAiSettings(undefined) matches the default ai settings", () => {
    expect(parseAiSettings(undefined)).toEqual(DEFAULT_SETTINGS.ai);
  });
});
