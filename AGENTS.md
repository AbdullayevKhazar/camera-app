# Development rules

- Read PROJECT_STATE.md first. Work only on the requested phase. Keep edits focused, reuse existing code and avoid placeholders, mock previews and speculative packages.
- Use strict TypeScript, npm and the lockfile. Verify new native packages against official Expo and React Native guidance. Target physical iPhones with Expo Development Client from Windows.
- Keep feature logic in `src/features`, shared UI in `src/components`, tokens in `src/theme` and native processing in `modules`. Create other shared files only when needed.
- Keep media local. Request permissions at point of use. Keep raw frames off JS and the bridge, cache GPU resources and separate SDR, Log and HDR processing.
- Expose only supported device capabilities. Verify saved output independently of preview. Measure on hardware before making performance or quality claims.
- Use accessible native typography, safe areas and 44 pt minimum controls. Never silently enroll users or hardcode purchase prices.
- No subagents, EAS builds or store submissions without explicit authorization. Never commit credentials or signing files.
- Run focused checks, fix new errors and update PROJECT_STATE.md. Keep progress reports under 150 words.
