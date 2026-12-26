#!/usr/bin/env bash
set -euo pipefail

HOME_DIR="${REPOWIKI_HOME:-/var/lib/safe4wiki}"
CORE_URL="${SAFE4WIKI_DEMO_CORE_URL:-http://core:8000/v1}"
LOCAL_MODEL="${SAFE4WIKI_DEMO_CHAT_MODEL:-tier_1_fast_non_cn}"
EMBED_MODEL="${SAFE4WIKI_DEMO_EMBED_MODEL:-embeddings_local}"

mkdir -p "$HOME_DIR"
chmod 700 "$HOME_DIR"

# Seed Safe4AI Inference Core model & embedding profiles on container boot (never write raw API key to disk).
node -e '
const fs = require("fs");
const path = require("path");
const home = process.argv[1];
const coreUrl = process.argv[2].replace(/\/+$/, "");
const localModel = process.argv[3];
const embedModel = process.argv[4];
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
      contextChars: 48000,
      maxTokens: 4096,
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
' "$HOME_DIR" "$CORE_URL" "$LOCAL_MODEL" "$EMBED_MODEL"

exec node /opt/safe4wiki/server/index.js
