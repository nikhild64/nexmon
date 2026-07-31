import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

// Define the strongly-typed context interface
interface AppContext {
  userId: string;
  dbSessionId: string;
  userRole: "admin" | "user";
}

// Create a tool that receives typed context
const getUserProfileTool = defineTool<z.ZodTypeAny, any, AppContext>({
  name: "get_user_profile",
  description: "Fetches user profile information using the injected AppContext",
  parameters: z.object({}),
  execute: async (_input, context) => {
    // context?.context is strongly typed as AppContext!
    const appCtx = context?.context;
    return {
      userId: appCtx?.userId || "unknown",
      role: appCtx?.userRole || "guest",
      dbSession: appCtx?.dbSessionId || "none",
      profileData: { name: "Alice", email: "alice@example.com" },
    };
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 18: Typed Context Dependency Injection ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log("[Notice] No NEXMON_API_KEY set. Demonstrating typed context structure:");
    console.log("Context type: { userId: string, dbSessionId: string, userRole: string }");
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  // Instantiate Agent with strongly-typed context
  const agent = createAgent<AppContext>({
    name: "ProfileAssistant",
    instructions: "Help the user fetch their profile using the profile tool.",
    provider,
    tools: [getUserProfileTool],
    context: {
      userId: "usr_998822",
      dbSessionId: "sess_abc123",
      userRole: "admin",
    },
  });

  const result = await agent.run({
    prompt: "Fetch my user profile information.",
    verbose: true,
  });

  console.log("\nAgent Response:\n", result.text);
}

main().catch(console.error);
