# Camera project

## Phase 01 · Foundation complete

- Initialized the iPhone app with Expo 58.1.4, React Native 0.88.2, React 19.3, strict TypeScript and npm. Keep screens and logic in `src/features`, shared views in `src/components` and tokens in `src/theme`.
- Use Node 22.23.3 from `.nvmrc` to match the [Expo SDK 58 iOS image](https://docs.expo.dev/build-reference/infrastructure/). Windows has 22.16.0. ESLint 10 cache packages require at least 22.18 on Node 22. Use TypeScript and Hooks rules while Expo's React and import plugins require ESLint 9.
- Run `npm ci` on a fresh checkout. Use `npm start` with a signed Expo development client installed.

## Phase 02 · Camera engine implemented

- [VisionCamera 5.2.5](https://visioncamera.margelo.com/docs) with Nitro Modules 0.37.2 and Nitro Image 0.15.2. The entry screen requests camera access. The live preview supports front/rear switching, native pinch zoom and tap focus where supported, orientation, foreground and interruption handling.
- Native photo capture writes a temporary file. [Expo Media Library](https://docs.expo.dev/versions/latest/sdk/media-library/) requests add-only access at first save. Retry or discard an unsaved photo during the session. Temporary files are removed after saving or discarding. No microphone or library read permission.
- The reported NitroModules startup crash occurred in Expo Go. App.tsx now checks the runtime before importing VisionCamera. Expo Go and clients without Nitro show setup guidance. Isolated startup checks covered both cases and both permission paths in a compatible client.

## Verification

Passed on temporary Node 22.23.3 with `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run doctor` (20/20), `npx expo install --check`, iOS config inspection, native dependency discovery and local iOS bundle export. Isolated capture checks covered duplicate taps, denial, retry, failure, discard and cleanup. No native build or device testing performed.

## Next

- Before building, confirm the working name Frame, replace `com.example.framecamera` in app.json, link the EAS project and [register the iPhone](https://docs.expo.dev/build/internal-distribution/) for internal distribution. With explicit approval, use the [iOS development profile](https://docs.expo.dev/develop/development-builds/create-a-build/), install it on the phone and open Frame with `npm start`.
- A new signed development client is needed for the native dependencies. On iPhone verify permissions and Settings return, front/rear preview, zoom, focus, interruptions, rotation and saved photos. Phase 03 LUT work remains deferred.
