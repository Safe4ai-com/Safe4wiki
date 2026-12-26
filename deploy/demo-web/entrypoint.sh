#!/usr/bin/env bash
set -euo pipefail

HOME_DIR="${REPOWIKI_HOME:-/var/lib/safe4wiki}"
CORE_URL="${SAFE4WIKI_DEMO_CORE_URL:-http://core:8000/v1}"
LOCAL_MODEL="${SAFE4WIKI_DEMO_CHAT_MODEL:-tier_1_fast_non_cn}"
EMBED_MODEL="${SAFE4WIKI_DEMO_EMBED_MODEL:-embeddings_local}"
CONTEXT_CHARS="${SAFE4WIKI_DEMO_CONTEXT_CHARS:-14000}"
MAX_TOKENS="${SAFE4WIKI_DEMO_MAX_TOKENS:-2048}"

mkdir -p "$HOME_DIR"
chmod 700 "$HOME_DIR"

# Seed Safe4AI Inference Core model & embedding profiles on container boot (never write raw API key to disk).
# contextChars/maxTokens are sized to fit vLLM --max-model-len 8192 without HTTP 400 context overflow.
node -e '
const fs = require("fs");
const path = require("path");
const home = process.argv[1];
const coreUrl = process.argv[2].replace(/\/+$/, "");
const localModel = process.argv[3];
const embedModel = process.argv[4];
const contextChars = Number(process.argv[5]) || 14000;
const maxTokens = Number(process.argv[6]) || 2048;
const settingsPath = path.join(home, "settings.json");

const settings = {
  default: "safe4ai-core-local",
  chatModel: "safe4ai-core-local",
  maxPages: "auto",
  language: "en",
  template: "standard",
  models: {
    "safe4ai-core-local": {
      provider: "openai",
      baseUrl: coreUrl,
      model: localModel,
      apiKey: "env:SAFE4AI_API_KEY",
      contextChars,
      maxTokens,
      concurrency: 1
    }
  },
  embedding: {
    enabled: true,
    baseUrl: coreUrl,
    model: embedModel,
    apiKey: "env:SAFE4AI_API_KEY"
  },
  publish: { method: "ssh" },
  gitTokens: {}
};

fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n", { mode: 0o600 });
' "$HOME_DIR" "$CORE_URL" "$LOCAL_MODEL" "$EMBED_MODEL" "$CONTEXT_CHARS" "$MAX_TOKENS"

exec node /opt/safe4wiki/server/index.js
