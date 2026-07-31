import { config } from "./env.js";

export const providerConfig = {
  baseUrl: config.baseUrl,
  apiKey: config.apiKey,
  model: config.model,
};
