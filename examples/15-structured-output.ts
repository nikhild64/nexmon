import { createAgent } from "../src/index.js";
import { z } from "zod";

// Define a rigorous response schema for the final output
const UserProfileSchema = z.object({
  fullName: z.string().describe("The user's full name"),
  age: z.number().describe("The user's age"),
  hobbies: z.array(z.string()).describe("A list of the user's hobbies"),
  isDeveloper: z.boolean().describe("Whether the user is a developer"),
});

const agent = createAgent({
  name: "ProfilerAgent",
  model: "gpt-4o-mini",
  instructions:
    "You extract detailed user profiles from unstructured text. You must output JSON matching the requested schema exactly.",
  responseSchema: UserProfileSchema,
});

async function run() {
  const unstructuredText =
    "My name is John Doe, I'm 29 years old. I like coding, hiking, and playing chess. I work as a software engineer at a startup.";
  console.log("Analyzing text: ", unstructuredText);
  console.log("---");

  const result = await agent.run(unstructuredText);

  console.log("Final Agent Output (Stringified JSON):");
  console.log(result.text);
  console.log("---");

  // Since we used responseSchema, we are guaranteed that the text parseable as the schema
  const parsed = UserProfileSchema.parse(JSON.parse(result.text));
  console.log("Parsed TypeScript Object:");
  console.log(parsed);

  console.log(`\nTokens used: ${result.usage.total_tokens}`);
}

run().catch(console.error);
