import { z } from "zod";
import { defineTool } from "../../../../src/index.js";

export const systemTimeTool = defineTool({
  name: "get_system_time",
  description: "Get the current system time",
  riskLevel: "LOW",
  parameters: z.object({}),
  async execute() {
    return { time: new Date().toISOString() };
  },
});
