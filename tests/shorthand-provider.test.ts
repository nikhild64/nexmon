import assert from "node:assert";
import { describe, it } from "node:test";
import { Provider, createAgent } from "../src/index.js";

describe("Provider & Agent Shorthand", () => {
  it("instantiates Provider with model option", () => {
    const provider = new Provider({ model: "gpt-4o-mini" });
    assert.strictEqual(provider.name, "openai-compatible");
    assert.strictEqual(provider.model, "gpt-4o-mini");
  });

  it("instantiates Provider with zero options defaulting to fallback model", () => {
    const provider = new Provider();
    assert.strictEqual(provider.name, "openai-compatible");
    assert.ok(provider.model);
  });

  it("supports string model shorthand in createAgent", () => {
    const agent = createAgent({
      name: "ShorthandAgent",
      model: "gpt-4o-mini",
      instructions: "You are a test assistant",
    });

    assert.ok(agent.config.provider);
    assert.strictEqual(agent.config.provider.model, "gpt-4o-mini");
    assert.strictEqual(agent.config.provider.name, "openai-compatible");
  });

  it("supports providerOptions in createAgent", () => {
    const agent = createAgent({
      name: "CustomBaseUrlAgent",
      model: "llama3.2",
      providerOptions: {
        baseUrl: "http://localhost:11434/v1",
      },
    });

    assert.ok(agent.config.provider);
    assert.strictEqual(agent.config.provider.model, "llama3.2");
  });
});
