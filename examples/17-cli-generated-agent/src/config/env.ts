import "dotenv/config";

export const config = {
  baseUrl: process.env.NEXMON_BASE_URL || "https://api.openai.com/v1",
  apiKey: process.env.NEXMON_API_KEY || "",
  model: process.env.NEXMON_MODEL || "gpt-4o-mini",
  vectorStoreType: process.env.NEXMON_VECTOR_STORE_TYPE || "in-memory",
  vectorStoreUrl: process.env.NEXMON_VECTOR_STORE_URL || "",
  vectorStoreKey: process.env.NEXMON_VECTOR_STORE_KEY || "",
  vectorCollection: process.env.NEXMON_VECTOR_COLLECTION || "nexmon_vectors",
};
