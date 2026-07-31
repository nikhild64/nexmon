import {
  Provider,
  codeInterpreterTool,
  createAgent,
  executeCommandTool,
  httpFetchTool,
  listDirectoryTool,
  readFileTool,
  writeFileTool,
} from "../src/index.js";

async function main() {
  const tools = [
    writeFileTool,
    readFileTool,
    listDirectoryTool,
    httpFetchTool,
    codeInterpreterTool,
    executeCommandTool,
  ];

  const agent = createAgent({
    name: "file-creator-agent",
    provider: new Provider(),
    tools,
    verbose: true,
    onApprovalRequest: async (req) => {
      console.log(`\n[HUMAN APPROVAL REQUIRED] Tool execution: ${req.toolName}`, req.input);
      return { approved: true };
    },
  });

  // Launch stateful CLI chat session
  await agent.startChatSession({
    banner: "Nexmon Conversational Agent (Stateful Chat Mode)",
  });
}

main().catch((err) => {
  console.error("Fatal Error in Chatbot:", err);
  process.exit(1);
});
