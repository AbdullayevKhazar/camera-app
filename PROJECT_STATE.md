# Camera project

## Phase 01 · Foundation complete

- Initialized the iPhone app with Expo 58.1.4, React Native 0.88.2, React 19.3, strict TypeScript and npm. Keep screens and logic in `src/features`, shared views in `src/components` and tokens in `src/theme`.
- Use Node 22.23.3 from `.nvmrc` to match the [Expo SDK 58 iOS image](https://docs.expo.dev/build-reference/infrastructure/). Windows has 22.16.0. ESLint 10 cache packages require at least 22.18 on Node 22. Use TypeScript and Hooks rules while Expo's React and import plugins require ESLint 9.
- Run `npm ci` on a fresh checkout. Use `npm start` with a signed Expo development client installed.

## Implementation status

- Phase 02 added device discovery, permissions and Photos saving. Expo Go lacks the native packages. Startup now checks for Nitro and FrameEngine. No development build is required to continue editing.
- Phase 03 added a local Swift Expo view with AVFoundation, Metal and Core Image for SDR preview and JPEG output. VisionCamera supplies permissions and device IDs. The native cache loads bundled 33³ binary resources.
- Phase 04 includes a centered swipe-to-apply Looks strip, intensity control, hold-to-compare, separate camera and film panels, landscape controls and a shared photo/video shutter. LUT loading runs off the capture queue. Visible previews target up to 10 updates/s on a cool device and slow or pause under load.
- Phase 05 generated 22 original 33³ looks with `node scripts/looks.mjs`. See assets/luts/README.md.
- Phase 06 added HEVC/AAC export and optional second ungraded recording. The second stream is encoded separately. Photos can preserve the original capture.
- Phase 07 added physical lens selection, supported SDR resolutions and rates, flash, torch, EV, ISO, shutter, focus and white balance. Native Apple Log ProRes and HLG HEVC modes bypass SDR processing. Codec availability is checked at mode entry.
- Phase 08 added ten adjustable effects, including stochastic grain and spatial halation and bloom.
- Phase 09 added RevenueCat purchases, restore, expiry and a complimentary access window from server firstSeen. Free capture includes Original, two legacy looks and one look from each of six collections.
- Phase 10 added thermal preview throttling, an app icon, EAS production versioning and tests. This is an uncompiled release candidate. No builds or submissions were run.

## Phase 02.1 · Native camera pipeline stability

Session changes and capture settings stay on `frame.session`. Both SDR delegates use `frame.samples`, with nonblocking limits of two video and sixteen audio samples outstanding on the serial `frame.media` worker. It grades frames and owns both writers. Stopping a take drains accepted work before finalization. Overload can still drop samples.

`frame.photo` handles one export at a time using shutter-time settings and the captured orientation metadata. Preview rendering, FPS targets, codecs, LUTs and JPEG quality are unchanged.

All 13 Node tests, TypeScript, ESLint and Swift syntax parsing (eight files) passed on Windows. The pipeline tests check source structure only. An iOS build and iPhone testing are pending. Check rapid capture and rotation, interruptions, preview stalls, memory, saved JPEG grading and recorded A/V sync with and without originals.

## Phase 02.2 · Metal preview rendering

The SDR preview uses `frame.render` for drawable acquisition, Core Image rendering and Metal submission. UIKit creates and retires fixed-size layers on main. One pending image is replaceable, with up to two GPU submissions in flight across transitions. Session, layout, activity and recording changes invalidate old work. Drawable failure waits for a fresh frame. The existing aspect-fit framing, tap mapping, drawable scale and thermal limits remain unchanged.

Windows checks include 16 Node tests, ESLint, TypeScript and syntax parsing of nine Swift files. The preview tests inspect source only. A native iOS build and iPhone profiling are pending. Check for flicker or stale images on resize, rotation, record transitions, backgrounding and lens changes. Measure drawable waits, GPU completion, memory and preview pacing. Verify framing, mirroring, LUT intensity and saved output independently.

## Phase 02.3 · Adaptive SDR preview

Preview starts at 30 FPS. Four healthy one-second windows with a source near 60 FPS, a compatible active format, frame duration and display, nominal thermals and normal power permit 60 FPS. Timing follows source PTS. Lower-rate sources are never duplicated. Two busy windows step down from 60 to 30, then reduce preview processing to 85% and 70% of fitted size if pressure persists. Each resolution step recovers after five clear windows. Serious or critical heat caps preview at 15 FPS with a cooldown. These are initial tuning values. The scheduler never selects a camera format or writes recording frame durations.

The render worker downsamples before grading the latest image. Full-resolution exports retain the original source. Visible thumbnails share one slot through publication and slow during interaction. They pause for recording, capture and sustained pressure. DEBUG builds report aggregate capture and presentation rates, skips, drops, GPU time when available, thermal state and processing dimensions.

Windows checks passed for 19 Node tests, lint, TypeScript and syntax parsing of both conditional branches in 11 engine files. The direct Swift scheduler test was skipped without a Swift interpreter. A separate timing simulation covered source rates and recovery. Run the scheduler checks with Swift and verify an iOS build on iPhone. Profile pacing and memory during interaction and recording, then compare framing, spatial effects, grain, color and saved JPEG/MOV output. No device measurements yet.

## Phase 02.4 · Video recording

SDR keeps capture callbacks nonblocking and both HEVC/AAC writers on the ordered media queue. The two outputs check readiness together and use the same source timestamps. Audio waits in a 16-packet FIFO through the first video and cannot run ahead of the latest video end. A stop allows up to ten asynchronous 10 ms audio retries. Each BGRA writer pool has an eight-buffer allocation threshold. Identical ungraded outputs share a read-only surface. The preview can reuse graded Rec.709 frames until pressure limits sharing.

Capture or encoder pressure reduces preview work. Thumbnails stay paused through finalization. The initial overload rule stops with a warning after at least 30 rejections in a sustained three-second window on either queue. A quiet gap over 0.5 seconds resets the window. Timestamp jumps over two seconds forward or half a second backward stop the take. Completed files survive sibling failures. HDR and Apple Log keep native file capture, reserve 64 MiB of disk space and guard delegate callbacks by output URL. Interruptions request finalization with best-effort background time.

Windows passed 22 tests, TypeScript, lint and Swift syntax parsing. Two Swift checks skipped without an interpreter. A native build and device profiling remain pending. Verify duration, long-take A/V sync, dual output timing, color, memory, DEBUG counters and pressure thresholds across supported formats. Exercise delayed audio, rapid stops, interruptions, backgrounding, heat, low disk and failed exports. Check each saved file independently.

## Phase 02.5 · Session recovery

The session queue owns idle, configuring, starting, running, interrupted, recovering, stopping and failed states. Starting requires a mounted foreground view, the React Native running prop, the latest camera request and camera permission. Interruptions suspend delivery and finalize a take once. Recovery waits for capture completion and never starts a recording. Ordinary foreground returns reuse the configured session. Media services resets and repeated errors rebuild the graph and restore the selected mode, supported SDR format, manual settings and zoom for the same lens.

Retries use 0.25, 1 and 2 second delays. Quick start/error cycles share the same budget until five seconds of stable running. Superseded requests invalidate pending retries. Exhaustion reports an error through onStatus. DEBUG logs cover state changes, interruptions, errors, attempts and recovery duration.

Windows passed 24 tests, TypeScript, lint and Swift syntax checks. Three Swift tests skipped without an interpreter. Verify a native build on iPhone. Exercise permission prompts and revocation, Control Center, calls, lock, rapid backgrounding, view remounts, switching cameras, pressure shutdown and media services resets. Check restored controls, preview freshness, observer cleanup and saved SDR, dual, HDR and Apple Log recordings independently.

## Phase 02.6 · React Native camera interactions

The recording indicator owns its timer. The native preview receives memoized settings and stays mounted across normal control and recording changes. Manual readouts, film controls and LUT intensity subscribe to screen-local values. Dials update their markers immediately, coalesce intermediate sends at 32 ms intervals and flush the release value. Switching controls or leaving the screen cancels pending work. Pinch zoom remains native. The LUT reel uses native-driven Animated transforms, selects the predicted snap target on release and reconciles the final position after momentum. Reanimated is absent from this project.

Windows checks passed for 29 tests, TypeScript, lint and formatting. Three Swift checks skipped without an interpreter. No Swift changes in this phase. Profile React commits and JS responsiveness on iPhone. Verify final dial values before capture, VoiceOver adjustments, fast LUT swipes, thumbnail alignment after rotation, recording timing, and cancellation when switching lenses or leaving the screen.

## Phase 03.1 · Native UI foundation

Expo 58.1.4 and React Native 0.88.2 are unchanged. Added `@expo/ui` 58.2.0 and `expo-glass-effect` 58.0.6 alongside `expo-symbols` 58.0.5 and `expo-haptics` 58.0.8. Reanimated and react-native-worklets remain absent. Both new pods declare iOS 16.4. Glass requires an eligible iOS 26+ runtime and build, plus both Expo capability checks. Reduce Transparency uses opaque surfaces. Reduce Motion selects a static fallback. See [Expo GlassEffect](https://docs.expo.dev/versions/v58.0.0/sdk/glass-effect/) and [Expo SwiftUI](https://docs.expo.dev/versions/v58.0.0/sdk/ui/swift-ui/).

Use a rebuilt iOS development client. In PowerShell run `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='1'` and `npm start`. The example uses one SwiftUI host for the picker, slider and buttons. Compare Automatic with Fallback and check Apply, Clear, SF Symbols and live accessibility changes. Stop Metro, clear the flag with `Remove-Item Env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE` and restart to return to the camera. The example is excluded from the production JS bundle.

TypeScript, lint, formatting, Expo version checks, all 20 Doctor checks, Apple autolinking and local iOS Metro exports passed. Tests passed 32 with three Swift skips on Windows. Native compilation and device behavior remain unverified. Use the pinned Node version for development. npm reported engine warnings on local Node 22.16.0 and 13 audit findings. No unrelated upgrades were applied.

## Phase 03.2 · Camera design tokens

New UI can import the immutable palette, semantic colors, typography, text scaling, spacing, radii, sizes and glass variants from `@/theme`. Existing screens retain the previous values through `@/theme/tokens`. Pair each text style with its matching scaling props. Use `cameraValue` for ISO, shutter, EV and other changing readouts. A 36 pt button face still needs a 44 pt target.

Apply the contrast backing locally behind preview controls. Use the Phase 03.1 material decision to choose one native glass surface or a single fallback fill. Four token tests cover runtime immutability, geometry, system text roles, sRGB contrast and material choices. Check Dynamic Type, live preview contrast and native glass on an iPhone when the tokens are adopted. No screens or native code changed in this phase.

## Phase 03.3 · Native glass buttons

Import `GlassIconButton`, `GlassButton`, `GlassToggleButton`, `GlassSelectableButton` and `GlassButtonRow` from `@/components/glass/GlassButtons`. Place adjacent buttons in one row to share the SwiftUI host. Pass a descriptive accessibility label for every icon-only control. The parent owns toggle and selection state. Small faces use a 44 pt layout slot. The native button owns the press. The fallback uses a single Pressable with native-driven feedback unless Reduce Motion is enabled.

For the isolated iPhone showcase, set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='buttons'` in PowerShell before `npm start`. Select Dark, Light or Photo and toggle Fallback. The count should advance once per action and stay unchanged for the lock. The value `1` still opens the Phase 03.1 example. Clear the variable and restart Metro to return to the unchanged camera.

The photo is [Fronalpstock](https://commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg) by Hannes Röst, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The local file is the Wikimedia 960 px thumbnail, displayed cropped to fit the showcase.

TypeScript, lint and local iOS Metro exports passed. Tests passed 40 with three Swift skips. The production JS export excluded the showcase and its asset. Check SwiftUI sizing, VoiceOver, actual tap counts, material contrast, larger text and accessibility changes on an iPhone using the Phase 03.1 native client.

## Phase 03.4 · Floating glass surfaces

Shared regular and clear GlassView surfaces support capsules, toolbars, panels, badges and safe-area floating panels. Nested buttons use plain faces. Segmented controls use the SwiftUI picker when space and accessibility allow, with scrollable React Native options for grouped, disabled or larger content. Mount floating panels alongside the preview in a full-window parent.

Set EXPO_PUBLIC_NATIVE_UI_EXAMPLE=surfaces in development. The photo icon cycles the local landscape, dark and light backgrounds. The half-circle forces opaque surfaces. The filter icon opens a dismissible example. All changes stay local to the showcase.

TypeScript and ESLint passed. Node tests passed 44 with 3 Swift checks skipped on Windows. Local iOS Metro exports included the showcase only in development. Verify material contrast, VoiceOver, Dynamic Type, Reduce Motion, Reduce Transparency, rotation, edge gestures and panel touch boundaries on hardware before camera integration.

## Phase 03.5 · Motion and haptics

Motion tokens live in `@/theme`. Shared hooks in `src/components/motion` use React Native Animated with the native driver because Reanimated and Worklets are absent. SwiftUI owns native interactions. Custom presses, selection, floating panels and value changes respect Reduce Motion. Pass the widest expected label to `AnimatedValueText.reserve` and set `continuous` during drags.

The new `@/utilities/haptics` methods are manual only. Future callers must supply the user's preference and current microphone state through `haptics.configure({ enabled, audioCaptureActive })`. Existing production camera calls and audio settings are unchanged.

Set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='motion'` before `npm start`. Test interrupted presses, rapid panel reversals, selection, flash symbol changes, ISO steps and slider, Reduce Motion and manual feedback. Check VoiceOver, larger text, Reduce Transparency, glass visibility during transitions and actual haptic delivery on an iPhone.

TypeScript, ESLint, whitespace checks and local iOS Metro exports passed. Node tests passed 50 with 3 Swift checks skipped on Windows. Production JS matched the Phase 03.4 export byte for byte. Native compilation and physical-device behavior remain unverified.

## Phase 04.1 · Production camera layout

The production camera now keeps one untransformed preview under safe-area controls. Flash or torch, capture status and settings occupy the top. Looks and settings open one collapsed-by-default panel with the existing Looks, Camera and Film content. Lenses and capture mode sit above the centered shutter in portrait and flank the capture row in short landscape windows. The native engine still owns aspect fit, focus coordinates, pinch and mirroring.

The top readout shows JPEG, SDR, a confirmed video format, HDR or Apple Log. Native status does not report a default resolution. Photos remains add-only. The gallery uses a separate cached thumbnail after saving, otherwise the Photos symbol. The Photos shortcut is best effort and shows guidance if iOS rejects the URL.

TypeScript, ESLint, whitespace checks and development and production iOS Metro exports passed. Tests passed 61 with 3 Swift skips on Windows. Geometry tests cover 11 window and inset combinations at five text scales. Tablet layouts were included in calculations only. The existing iPhone-only app configuration remains unchanged.

Use a client containing the Phase 03.1 modules. Verify glass and fallback contrast, Dynamic Island clearance, VoiceOver and large text, rotation during comparison or recording, panel scroll and dial gestures, corner focus on both cameras, mode switching, thumbnail loading and the Photos shortcut on device. No native compilation or visual device checks were performed here.

## Phase 04.2 · Floating camera top controls

The production top bar uses symmetric 44 pt control slots, 16 pt safe-area padding, a centered glass format capsule and an isolated recording timer. The format panel handles outside dismissal above the preview and waits for the lower tools to close. Pro video options use only device-reported resolution and frame-rate keys. Selection feedback is limited to enabled actions outside recording. Settings still opens the existing tools.

Photo.swift implements JPEG with flash off or on only. No automatic flash, selectable aspect ratio, RAW or HEIF is exposed. SDR displays confirmed format selections and otherwise shows SDR. Direct.swift sets HDR and Apple Log to 30 fps without reporting dimensions. Their resolution is omitted.

TypeScript, ESLint, whitespace checks and both local iOS Metro exports passed. Node tests passed 66 with 3 Swift checks skipped on Windows. Verify real camera capabilities and output, VoiceOver dismissal without tap-to-focus, large text, bright and dark glass contrast, rotation and timer continuity on an iPhone with the Phase 03.1 modules. No native build or hardware testing was performed.

## Phase 04.3 · Animated camera shutter

CameraShutterButton replaces Shutter with a fixed 80 pt ring and one persistent 66 pt inner view. React Native Animated drives color, opacity, scale and radius natively. Reanimated and Worklets are absent. The confirmed recording flag alone selects the 34 pt stop square. Processing keeps the shape mounted. Reduce Motion applies final values immediately. Photo feedback uses the existing haptic utility after command dispatch. Recording actions skip haptics around microphone use.

Set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='shutter'` before `npm start` for the camera-free development showcase. Tap the shutter, then Confirm or Fail. Test Interrupt, rapid mode changes and Reduce Motion. The showcase is absent from the production Metro export.

TypeScript, ESLint, whitespace checks and local iOS Metro exports passed. Tests passed 73 with 3 Swift checks skipped on Windows. The camera screen changed only at the shutter import and binding. Verify real press cancellation, spring motion and corner rendering, VoiceOver, permissions, hardware haptics, recording interruptions and preview continuity on an iPhone. No native compilation or physical-device testing was performed.

## Phase 04.5 · Camera zoom

CameraZoomControl uses a 44 pt glass capsule for the discovered physical lenses. Selecting a different camera ID still reconfigures the session. Physical switching stays unavailable during recording and direct HDR or Apple Log capture. FrameEngine retains its existing pinch recognizer.

At Phase 04.5 the numeric controls were development-only. Phase 05.6.2A connected them to FrameEngine. See [ZOOM_NATIVE.md](ZOOM_NATIVE.md) for current production behavior.

Set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='zoom'` before `npm start` for simulated rear, telephoto, front and fixed ranges. Hold a preset and drag, add a second touch to end the gesture or try the pinch area. The dial uses React Native responders, Animated transforms and the existing bounded dial scheduler. Reanimated and Gesture Handler are absent.

TypeScript, ESLint and local iOS Metro exports passed. The showcase is absent from the production bundle. Tests passed 80 including seven zoom tests, with three Swift checks skipped on Windows. Verify lens switching, pinch versus focus, accessible touch targets, wheel responsiveness, haptics and saved media on iPhone. No native compilation or device profiling was performed.

## Phase 04.6 · Focus and exposure

The SDR viewfinder observes single taps without owning the native gesture. A 72 pt reticle marks the tapped area for 2.5 seconds after interaction. Swift retains focus mapping, mirroring and pinch. Eligible Pro users can drag the sun to adjust EV within reported limits. The slider and manual dial share the last accepted bias. Recording, direct modes and custom ISO or shutter settings exclude the slider. Motion uses React Native Animated. VoiceOver has adjustable EV and localized English and Azerbaijani labels.

The initial overlay used estimated image bounds and lacked device confirmation. The audit follow-up below supersedes those limitations. See [FOCUS_NATIVE.md](FOCUS_NATIVE.md).

Set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='focus'` before `npm start` for the isolated example, including simulated full and partial lock. TypeScript, ESLint, formatting and local development and production iOS Metro exports passed. The example is excluded from production. Tests passed 89 including nine focus tests, with three Swift checks skipped on Windows. Verify tap and pinch routing, edge placement, manual settings, saved output, rotation, recording and accessibility on iPhone. No native compilation or hardware verification was performed.

## Phase 04.7 · Video recording interface

The production camera uses one command and native confirmation snapshot. FrameEngine's recording event anchors an isolated monotonic HH:MM:SS timer. The timer replaces the format control while peripheral controls fade out of their fixed slots. Only confirmed format keys or the direct mode's configured 30 FPS appear beside the timer. The existing shutter stays mounted. Native pinch and SDR tap-to-focus remain available. Torch, physical lens switching and EV stay unavailable during recording.

Stopping shows progress while the UI awaits the matching recording completion. Leaving the foreground clears the live readout without sending another stop. A warning can accompany a valid file. Photos success and the gallery media type update only after all requested saves succeed. The retry panel keeps the remaining file after a partial save.

Native gaps remain in `modules/frame/ios/Movie.swift`, `Direct.swift` and `Session.swift`. There is no live duration, audio meter, separate finalization event, immediate notification of every native interruption, storage or thermal telemetry, or video poster. A future bridge could publish take-scoped start, stop and interruption events, elapsed media time and throttled channel levels from existing capture audio where available. Provide a small poster after movie finalization for the add-only gallery. Until then, native-only interruptions can remain visible until the terminal callback. Finishing describes a pending result. Movie saves use a video symbol. No audio levels or device metrics are simulated in production.

Set `$env:EXPO_PUBLIC_NATIVE_UI_EXAMPLE='recording'` before `npm start` for the development example. Use the shutter or select a state to inspect a long take, interruptions, warnings and save retry. Verify actual elapsed time against saved media, audio sync, direct modes, low storage, Photos permissions, interruptions, stop availability, glass contrast, safe areas, rotation and VoiceOver on iPhone.

TypeScript, ESLint, formatting, whitespace and both local iOS Metro exports passed. The production bundle excludes the recording example. Tests passed 95 including six new recording UI tests, with three Swift checks skipped on Windows. Preview and shutter placement checks are structural. No native compilation, visual device checks or performance measurements were performed.

## Phase 05.2 · Offline color validation

The [color contract and methodology](scripts/color/README.md) preserve encoded unit-domain SDR sRGB for all 22 bundled 33³ looks. Run `npm run color:audit` for the table, `npm run --silent color:audit -- --json` for all measurements, `npm run color:validate` for baseline drift and `npm run color:test` for focused tests. Normal commands never refresh the baseline. Review intentional differences before replacing it.

The sdr-srgb-v1 baseline reproduces Phase 05.1 with 12 profiles hitting interior limits and 12 with luminance reversals. Chrome reaches 40.29%, Tokyo Night 31.90% and Golden Hour 21.83%. All grayscale ramps are nondecreasing. These are lattice measurements. The offline trilinear and opaque intensity models still need a native identity and export comparison on iPhone.

Windows checks passed for TypeScript, ESLint, both JSON commands, 11 color tests and the full suite of 106 passing tests with three Swift skips. No camera, recipe or LUT changes. Phase 05.3 can compare future offline transforms against the baseline.

## Phase 05.3 · Experimental offline LUT generator

The [generator and recipe guide](scripts/color/generator/README.md) covers encoded SDR sRGB, OKLab grading, independent monochrome mixing, smooth gamut compression and eight development fixtures. Use `npm run color:generator:test` and `npm run color:compare`. Add `-- --json` to the comparison for per-ramp, interpolation, synthetic skin and worst luminance edge details. `npm run color:generate:experimental` writes only to ignored `dist/experimental-luts/33/` by default. Production recipes, looks and the Phase 05.2 baseline are unchanged.

The eight 33³ fixtures had zero interior limit hits, grayscale falls, flat test ramps or safety clamps. Six still have RGB-axis luminance reversals. The high-chroma stress case reached a 0.02884 relative luminance drop and a maximum sampled interpolation error of 6.15 RGB codes out of 255. Review highlight lightness changes, dark blues and saturated surfaces during calibration. These are synthetic fixtures. Native interpolation, saved output and photographic quality need independent device checks.

TypeScript, lint, production baseline validation and the ten generator tests passed. The full Windows suite passed 116 tests with three Swift skips. No native build or camera changes.

## Phase 05.4.1 · Soft Portrait calibration

Run `npm run color:portrait` to recreate the three experimental 33³ cubes, `measurements.json` and standalone `index.html` in ignored `dist/calibration/soft-portrait/`. Open the HTML directly in Chrome. It embeds the five transforms and offline sampler. Select a local SDR image or synthetic chart. Recipes and report sources live in `scripts/color/portrait/`. The production collection and numerical baseline are unchanged. No candidate is selected for deployment.

Natural, Cream and Editorial all passed the 33³ lattice checks with no interior limit hits, safety clamps, grayscale falls or color-axis reversals. Natural showed the smallest mean absolute synthetic skin hue change. Editorial showed the smallest worst-case interpolation error among candidates. The earlier fixture's ten drops of at least 0.001 relative luminance were all blue increments in bright cyan. Inspect white fabrics, skin variation, dark hair and saturated environments on real photographs before choosing a profile. Browser rendering does not establish native color accuracy.

Offline Chrome checks covered file opening, synthetic charts, JPEG and PNG, drag-and-drop, EXIF rotation, zoom, pan, slider, intensity and full screen. TypeScript, lint, baseline validation and 119 tests passed with three Swift skips. No runtime code or native build changes.

## Phase 05.4.1B · Rich Portrait recalibration

`npm run color:portrait` rebuilds the local studio and numerical report in `dist/calibration/soft-portrait/`. The original A–C cubes and all 22 production LUTs retain their previous SHA-256 hashes. The original viewer matched the offline sampler at full strength on the sRGB test image. Intermediate blending could differ by one 8-bit code. The studio now rounds after blending.

The right pane edits A–F independently. A 17³ live draft resolves to the same 33³ table as the offline generator. Run `npm run color:portrait:export -- "<downloaded-recipe.json>"` to write `adjusted/<recipe-id>.cube` under the studio folder. Intensity defaults to 1 and is baked into encoded SDR output after gamut mapping. Use the resulting cube at full strength.

D, E and F had zero interior endpoint hits, clamps, gray falls and axis reversals. Midtone slopes measured 1.044, 1.051 and 1.093. Mean absolute hue shifts across nine synthetic skin probes measured 0.175°, 0.631° and 0.585°. Offline Chrome matched the regenerated adjusted E preview at 67% on 1,024 pixels. TypeScript, lint, baseline validation and 122 tests passed with three skips. Real portraits and device output still need review before choosing a production profile.

## Phase 05.4.2 · Cinema recovery

Run `npm run color:cinema` for the [six new Cinema recipes and report](scripts/color/cinema/README.md). The experimental 33³ SDR sRGB cubes for Cinema 35, Teal, Noir, Gold, Night and Vintage live in `dist/calibration/cinema/` with `measurements.json`. The original production Cinema 35 is a separate read-only reference. Each of the four collection commands produced identical `dist/calibration/soft-portrait/index.html` with 24 experimental profiles. Offline Chrome matched all 24 serialized tables on 256 RGB samples each and verified the production comparison, thumbnails, edit persistence, reset and Cinema JSON download.

All six had zero endpoint hits, safety clamps, axis reversals and grayscale falls. No luminance falls or flat runs appeared across 102 ramps. The maximum sampled error was 1.546 codes across the off-grid probes and 1.937 across the ramps. Existing experimental cubes, production LUTs and previous numerical results retained their hashes when excluding the six added Golden Hour comparisons. TypeScript, lint, production validation and 134 tests passed with three skips. Verify real photographs and saved iPhone output before deployment. No camera runtime changes.

## Phase 05.4.3 · Golden Hour professional collection

Run `npm run color:golden-hour` to rebuild the [six experimental profiles and report](scripts/color/golden-hour/README.md) in `dist/calibration/golden-hour/` and the shared `dist/calibration/soft-portrait/index.html`. The studio retains the uploaded photo, zoom, slider mode and per-profile edits across collections. All six Golden Hour profiles now include comparisons with Cinema Gold and production Cinema 35.

All six 33³ cubes had zero endpoint hits, safety clamps, lattice luminance reversals and test ramp falls. Worst sampled errors were 2.523 RGB codes on dark blue, 2.046 on yellow and 0.478 on orange. TypeScript, lint and the production baseline passed. The full suite passed 126 tests including 31 focused color checks, with three skips. Chrome checks used a local JPEG over loopback. Verify real portraits, skies, water, neutral surfaces and saved iPhone output before integration. No native, recording or production LUT changes.

## Phase 05.4.4 · Chrome professional collection

Run `npm run color:chrome` to generate Classic, Vivid, Deep, Street, Pacific and Editorial under `dist/calibration/chrome/`. The [Chrome report](scripts/color/chrome/README.md) compares each 33³ table to the unchanged production Chrome. Open `dist/calibration/soft-portrait/index.html` for Original and all experimental collections.

Production Chrome measured 40.294% interior clipping and 21,033 RGB-axis luminance reversals. All six new profiles measured zero for both, with no falls or flat runs across 17 additional ramps. Worst sampled interpolation error was 2.482 codes. Physical iPhone previews and saved media still need independent checks. Chrome browser checks used a local JPEG over loopback, including collection changes, thumbnails, zoom, slider, intensity and the production comparison. The full suite passed 130 tests with three skips. TypeScript, lint and the production baseline passed. No production or native changes.

## Phase 05.4.5 · Tokyo Night professional collection

Run `npm run color:tokyo-night` to regenerate [Tokyo Night, Cyberpunk, Shibuya, Midnight Blue, Rainy Tokyo and Neon Rouge](scripts/color/tokyo-night/README.md). The six experimental 33³ SDR sRGB cubes and `measurements.json` live in `dist/calibration/tokyo-night/`. This phase brought the shared studio to 30 experimental profiles across five collections. The original production Tokyo Night is a separate comparison reference.

The shipped reference had 31.902% interior clipping and 15,185 axis reversals. All six experimental tables had zero endpoint hits, safety clamps and axis reversals. All 120 ramps retained separation. Peak sampled error was 2.426 codes on the Midnight Blue street lamp. The largest near-black chroma gain was 1.113× for Rainy Tokyo. Among 165 comparisons, Shibuya and Chrome Pacific were closest at 6.63 RMS codes. Check noisy high-ISO shadows, faces under cyan light, LED lettering and saved iPhone output before production use.

Offline Chrome matched 256 test pixels per profile against all 30 cubes. Imported image, thumbnails, zoom, comparison slider, intensity, adjustments, reset and recipe download passed. TypeScript, lint, production baseline and 138 tests passed with three skips. The existing 24 experimental tables and production camera remain unchanged.

## Phase 05.4.6 · Professional Noir collection

Run `npm run color:noir` for the [Noir recipes and numerical report](scripts/color/noir/README.md). The six 33³ SDR sRGB cubes and `measurements.json` are in `dist/calibration/noir/`. Open `dist/calibration/soft-portrait/index.html` for all 36 experimental profiles in six collections. Noir supports linear RGB mixer adjustments, with production Noir and Silver Mist as read-only references. Cinema Noir remains in Cinema.

Classic, Contrast, Portrait, Silver and Street had equal RGB channels at all nodes. Noir 1975 intentionally warms midtones by up to 1.804 codes with neutral endpoints. All six had zero clipping, safety clamps or luminance reversals. All 78 ramps passed with no flat runs. The largest interpolation error was 1.676 codes near black on the 1975 green ramp. Nine of 630 experimental pairs fell below 6 RMS codes, all from earlier collections. No profiles were removed.

All six commands share one builder. Noir and Tokyo Night produced identical studio HTML. Offline Chrome matched all 36 tables at 256 test pixels each and reproduced a downloaded Noir Portrait edit. The existing 30 experimental LUTs, five reports and 22 production LUTs retained their hashes. TypeScript, lint, production baseline and 143 tests passed with three skips. Real skin, dark textures and saved iPhone output still need evaluation. No native or production UI changes.

## Phase 05.5 · Final collection audit

Open the [comparison studio](dist/calibration/soft-portrait/index.html) or [final audit](dist/calibration/audit/index.html) locally. The audit includes the 36 IDs, hash manifest, common numerical tests, synthetic probes, all 630 pairs, RGB and perceptual matrices, and Swift integration notes. Full precision data is in `dist/calibration/audit/results.json`. From a clean checkout run a collection build first, then `npm run color:final-audit`. Use `node scripts/color/portrait/build.mjs --studio-only` to update only the existing studio. Generated files live under ignored `dist/`.

All 36 version 1 experimental cubes regenerated byte for byte and matched their registered tables. No lattice clipping, safety clamps, positive-axis reversals, gray falls or flat ramp runs were found. The highest interpolation discrepancy on targeted ramps was 7.53 codes in Soft Portrait B near black. The multi-metric comparison found no exact duplicates, nine near matches and 43 additional review flags. Review Rich Natural and Vivid Editorial against Chrome Classic and compare Premium Portrait against Cinema 35. No recipes were changed or removed.

All view supports search, collection filtering, favorites and synchronized comparison of up to four profiles. Review decisions and notes use browser storage when available. Export a JSON backup before moving the HTML file. Inspection is opt-in and measures 8-bit right-view image pixels. Offline Chrome exercised all 36 selections, image persistence, edits and recipe export, review import/export and reload, keyboard navigation, inspection, full screen, zoom and pan. TypeScript, ESLint, baseline and 145 tests passed with three skips. All 58 LUT files, prior reports and recipe sources retained their hashes.

The existing Swift parser appears structurally compatible. The experimental text assets total 44.42 MiB and their RGBA float payloads total 19.74 MiB, above the 16 MiB cache target. Keep lazy loading. Resolve resource names and explicit free/Pro access by stable ID before integration. Swift execution, native preview, saved SDR output and real photographic review remain unverified. No native, production UI or RevenueCat changes.

## Phase 05.6.1 · Production LUT registry and resources

[Production catalog](src/features/filters/catalog.ts) pins all 36 Phase 05.5 SHA-256 hashes in six groups of six. The stable recipe IDs are independent of labels and order. Use `cameraLooks` for preview resources. The `profileResource(id, pro)` lookup enforces collection access for capture.

Run `npm run color:sync-production` to generate missing files from source recipes or append `-- --check` for read-only verification. Both validate the catalog, source outputs and destination hashes. Review changes to approved pins and unexpected or modified files explicitly. Sync never overwrites them. The [manifest](modules/frame/ios/Profiles/manifest.json) inventories the source files. Keep the recipes, manifest, cubes and generated binary resources together in version control. No runtime or build dependency on ignored calibration output.

The existing 22 names in `Looks/` still resolve exactly. Original remains an empty-string bypass. The camera stores selection in component state with no durable selection to migrate. Retire legacy assets only after explicit replacement decisions, migration and offline compatibility checks. Never infer a mapping from matching titles. The additional 44.42 MiB makes 62.52 MiB of raw cube files during coexistence, before packaging and compression.

The loader shares in-flight loads by bundled stem. A memory warning clears the cache and prevents pending loads from refilling it. Active grade snapshots retain their cubes. A 33³ RGBA Float32 table costs 561.52 KiB excluding object and GPU overhead. No preload or changes to mix, film, HDR or Log.

Windows checks passed for deterministic standalone regeneration, all fingerprints, zero new clamps, interior hits and luminance reversals, the legacy baseline, ten generator tests, TypeScript, lint, Expo config, Apple autolinking and 14 Swift syntax parses. Full suite passed 151 with three skips without Swift. Expo Doctor passed 18/20, flagging existing direct npm and patch mismatches for Expo and @expo/ui. Git ignore checks include all 58 cubes. No actual EAS archive or iOS build was produced. Verify CocoaPods copying, case-exact main bundle lookup, cold and concurrent loads, pressure eviction, rapid selection, SDR thumbnails and preview against saved photos and video, and HDR/Log bypass on an iPhone.

## Phase 05.6.2 · Live LUT selection and capture

The reel resolves the 36 production IDs and 22 legacy names through [cameraLooks](src/features/filters/catalog.ts). Matching legacy titles are labeled separately. See Premium capture access below for current preview and capture rules.

The native look command accepts a bundled resource stem and a separate ID. The serial loader keeps the previous grade until the session queue commits an immutable ID and cube together. The latest request reconciles the reel to the actual applied ID, including on load failure. Selection and thumbnails share the 16 MiB cache. No speculative prefetch. Visible thumbnails use one reduced ungraded frame, full-strength individual cubes and no film. Recording suspends those batches.

SDR preview downsamples before grading. The encoded sRGB grade applies a single LUT blend, then film. Original clears the LUT, zero mix retains its selection and both leave independent film available. Hold-to-compare bypasses both on preview. Photo and record commands carry the final normalized dial value to avoid React prop timing races. JPEG export uses the full-resolution shutter snapshot and AVFoundation orientation and mirroring metadata. SDR takes freeze that grade until stop. Writer output retains Rec.709 conversion. Preview reuses compatible graded writer buffers without a second grade. Clean companion outputs and direct HDR and Apple Log paths remain separate.

Windows passed 157 tests, with four skipped for missing Swift or Apple frameworks. TypeScript, ESLint, formatting, legacy baseline, 36 production fingerprints and syntax parsing for 14 native files plus the new Swift test passed. Expo Doctor passed 18/20 with the existing npm and Expo patch findings. [Live LUT tests](tests/live-luts.test.mjs) distinguish offline reference math and source checks from the macOS Core Image test. No device or native compilation results.

**Rebuild the native client before running this JS.** The look, snap and record signatures changed. Verify rapid switching, missing assets, entitlement expiry, 0/25/50/75/100% intensity, immediate shots, front mirroring, recording locks, clean originals and memory pressure on iPhone. Compare saved files independently with preview and thumbnails under controlled light. Sensor processing, downsampling, spatial film scale, JPEG color management and Rec.709 encode and display can differ.

## Phase 05.6.2A · Native zoom integration

FrameEngine now emits version 1 zoom snapshots and accepts camera- and generation-checked commands on the existing session queue. Effective limits include the active format. Native pinch coalesces incremental scales with a final flush, tap waits for pinch failure and new input cancels obsolete ramps. Capability and lifecycle changes replace the source. See [ZOOM_NATIVE.md](ZOOM_NATIVE.md) for the contract.

Verified iOS 18+ display conversion enables the existing production presets, long-press logarithmic wheel and VoiceOver adjustment. Physical choices remain explicit. Named lenses remain the fallback when numeric conversion is unavailable. Only adjustable SDR configurations with an active enabled video connection expose recording zoom. Direct HDR and Apple Log controls remain disabled. The preview, LUTs, capture quality and access rules are unchanged.

Windows passed 164 tests with five platform-dependent skips, TypeScript, ESLint and Swift syntax parsing of 16 module files and the zoom policy test. No Swift compilation, AVFoundation execution or device profiling was available. Rebuild the native client and verify display factors, lens selection, ramp completion and reversal, pinch versus tap, accessibility, recording continuity, saved media, format changes, interruptions and recovery on iPhone.

## Critical audit fixes · Session, recording and media recovery

FrameEngine reports session transitions for the current view revision. Only running enables capture, including after an interruption without a configuration change. Terminal failures expose Retry even after a successful start. Retry remounts the preview after pending capture work finishes.

Explicit startRecording and stopRecording commands use increasing take IDs on the session queue. SDR and direct recording share rejection, finishing and terminal status handling. A stale stop cannot start a new take or stop its successor. App suspension still ends the take.

New JPEG and MOV outputs use Application Support/FramePending, excluded from backup. Capture UUIDs and main/original roles in filenames survive sandbox path changes. Camera mount scans remaining files. A serial queue saves with add-only Photos access and retries only outstanding resources. PhotoKit moves each successful resource. Explicit discard affects only the remaining files in that request. Companion export failures report a warning and preserve any valid sibling. The gallery uses a separate thumbnail to avoid opening a source during transfer.

Windows checks passed TypeScript and ESLint. The Node suite passed 172 tests with five platform skips. Swift syntax parsing covered 17 module files and three test files. Native compilation and runtime behavior remain unverified. Rebuild the iOS client before using these bridge changes. On iPhone verify retry after startup and interruptions, rapid and stale stops, SDR and direct finalization, denied Photos access, storage exhaustion, relaunch between paired saves, duplicate prevention and discard. Force-quitting during encoding can leave incomplete media that Photos cannot import. The inbox cannot recover legacy temporary files without capture metadata.

At this stage, Expo Doctor passed 18 of 20 checks. Audit fixes #14 and #15 below resolve both findings. Repository formatting flagged 16 unrelated skill and Playwright output files.

## Audit fixes #5 and #9 · Native focus, metering and manual readback

FrameEngine reports accepted SDR points and the fitted image rectangle from the oriented video buffer. A 500 ms hold or VoiceOver center action requests eligible AF and AE locks. The overlay distinguishes partial and combined confirmation. Unlock restores only owned modes and points. Taps preserve manual lens position and custom exposure. SDR recording retains eligible tap autofocus and pinch. New metering, locking and dial changes stay disabled while recording. Direct HDR and Apple Log touch mapping remains unverified and disabled.

Manual readbacks use device completion handlers on the session queue, scoped by camera, generation and pending request. EV, paired ISO and shutter duration, lens position and gain-derived Kelvin update from the hardware. Rejected, superseded or clamped adjustments cannot leave the requested value displayed as confirmed.

Windows validation passed TypeScript, ESLint and 176 Node tests with six platform skips. Syntax parsing covered 19 module files and four Swift test files. No native compilation or device execution. A rebuilt iOS client is required. Verify real AE/AF convergence and loss, partial unlock, front mirroring and both landscape orientations, pinch conflicts, slider rollback, interruptions and saved photo and video results including frame timing and A/V sync on iPhone.

## Audit fixes #14 and #15 · SDK 58 compatibility and camera startup

Removed the direct npm dependency and updated the lockfile to Expo 58.1.5 and @expo/ui 58.2.1. React Native remains 0.88.2. React Native Purchases stays pinned at 11.1.1 with the existing PurchasesHybridCommon 20.16.0 pod requirement.

FrameEngine initially exported API version 1 and the supported bridge capabilities. Startup verifies that contract, the module functions, SDK 58 default view methods and required native modules before loading CameraRoot. Missing, mismatched or incomplete clients see a rebuild message before camera permission or capture. Device features still depend on the active camera. Increment the API version for breaking changes and recheck Expo's view registration on SDK upgrades.

Expo Doctor passed 20/20. Expo dependency checks, npm dependency tree, TypeScript, ESLint, Apple autolinking and Swift syntax parsing passed. Tests passed 180 with six platform skips. Rebuild the native iOS client before loading this JS. Older builds have no API version. Native compilation, CocoaPods installation and physical startup remain unverified.

## Premium capture access

Everyone can preview Original and all 58 bundled looks. The free collection picks are Soft Portrait A – Natural, Cinema 35, Golden Hour, Chrome Classic, Tokyo Night and Noir Classic. Original and the separate legacy Cinema 35 and Tokyo Night remain free. The other 30 collection profiles and 20 legacy looks require Pro for capture. Locked reel items have an accessible preview label.

Photo and video starts check the committed LUT and the access deadline, including after microphone permission. The existing RevenueCat entitlement, seven complimentary days and verified internal TestFlight grant supply that deadline. FrameEngine API v3 requires the `captureAccess` capability and `settings.proUntil` in milliseconds. Swift checks the deadline and applied ID on the session queue. Access loss clears film effects, retains bundled previews and restores automatic controls and default SDR configuration after any active capture finishes. Stop, finalization, saving and recovery remain available.

A fresh iOS binary is required. Windows checks passed for TypeScript, ESLint, formatting, 36 production LUT fingerprints and Swift syntax. The suite passed 186 tests with six platform skips. Native compilation and iPhone verification remain outstanding. Check purchase and restore, trial expiry, internal access, locked previews, free capture and expiry during permission prompts and active SDR, HDR and Apple Log recordings. Confirm output and media recovery on device.

## Native SDR film effects

[Film.swift](modules/frame/ios/Film.swift) keeps the encoded sRGB LUT blend first. Bloom, halation and vignette share a single conversion to linear light and back when enabled. Bloom and halation share a highlight blur with a short edge capped at 540 pixels and a radius proportional to image size. The main image retains its resolution. A dark receiving mask limits the warm fringe to contrast edges. Vignette uses a centered elliptical falloff. Fade lifts encoded black by up to 0.08 and preserves white. Neutral grain is strongest around midgray and uses a shared phase for paired preview and writer frames. Disabled effects bypass their processing.

The existing Pro gate, camera controls, capture snapshots, clean originals, recording settings and direct HDR and Apple Log paths are unchanged. Windows passed TypeScript, lint, Swift syntax parsing and all 36 production LUT fingerprint checks. The regression suite passed 189 tests with seven platform skips. [Film checks](tests/film.test.mjs) cover source and reference math. [Core Image pixel checks](tests/FilmChecks.swift) require macOS and Swift. A new native binary is needed to evaluate these changes. Verify highlight edges, grain in motion, black levels, preview versus JPEG and SDR recording at multiple resolutions and orientations, GPU time and thermal load on iPhone. No native compile or device measurement yet.

## Binary LUT storage and loading

Run `npm run color:bundle` after regenerating approved sources, or `npm run color:bundle -- --check` to verify without writing. The [converter](scripts/color/bundle-luts.mjs) checks source SHA-256 pins for all 36 collection and 22 legacy profiles. The pod includes only [LUTs/*.lut33](modules/frame/ios/LUTs/). The original `Looks/` and `Profiles/` text tables remain regeneration inputs. Each binary contains exactly 574,992 bytes of red-fastest, opaque RGBA Float32 little-endian data in encoded SDR sRGB. No header or quantization beyond the camera's existing Float32 conversion.

[Grade.swift](modules/frame/ios/Grade.swift) requests memory mapping when safe and checks payload length. Integrity checking runs offline. Only the first request for a missing key resolves and reads the asset. The selection and thumbnail workers share that result. The least-recently-used cache holds up to 16 MiB of payloads (29 bundled tables). This excludes live grades, in-flight work and GPU resources.

Measured on Windows x64 with Node 26.15.1 using `npm run color:benchmark`. Raw files totaled 65,554,169 bytes before and 33,349,536 after (49.13% smaller). Separate level-6 raw DEFLATE streams totaled 25,468,613 and 21,224,425 bytes (16.66% smaller). Five alternating passes after warm-up, 290 loads per representation, gave median per-file times of 28.911 ms for reading, parsing and packing text and 0.776 ms for reading a ready binary. The 95th percentiles were 47.485 and 1.086 ms. This measures Node's offline parser and warm filesystem reads without an application cache. iOS launch, camera latency, GPU upload and actual IPA sizes remain unmeasured.

The [regression checks](tests/bundled-luts.test.mjs) matched all 6,253,038 RGB Float32 values and 2,084,346 opaque alpha values with deterministic regeneration. TypeScript, lint, Swift syntax, legacy baseline and the suite passed (192 tests, seven platform skips). A fresh iOS binary is needed. Verify CocoaPods resource copying, binary rendering against reference values, concurrent loads, pressure eviction and cold/warm camera timings on Apple hardware. The expanded [Core Image checks](tests/GradeChecks.swift) require macOS and Swift.

## Production Looks selector

The [floating collection capsule](src/features/filters/LookCollections.tsx) uses the existing glass and accessibility fallbacks. All, Favorites, six collections and Legacy each include Original. Switching groups retains the applied look when present, otherwise it selects the first look or Original for an empty list. The heart saves stable bundled IDs in the local Documents file `look-favorites-v1.json`. Favorite status never changes capture access.

The [reel](src/features/filters/LookReel.tsx) uses a horizontal FlatList with a three-viewport window and batches of four lightweight cells. Only viewable items mount FrameThumbnail. The existing native visibility, scrolling, recording and thermal guards still apply. Selection uses the shared spring and haptic policy. The [SwiftUI slider](src/features/filters/LookIntensity.tsx) coalesces intermediate changes and flushes the final value. Tap the percentage for full intensity. Hold the existing comparison control to see the original preview.

TypeScript and lint passed. The suite passed 199 tests with seven platform skips, including new [selector checks](tests/look-selector.test.mjs) for coverage, selection, persistence, write recovery and slider handlers. No native, LUT asset or entitlement changes. Verify snapping and fast flings, thumbnail visibility, slider gestures, hold-to-compare, favorites after relaunch, VoiceOver, Reduce Motion, small landscape layouts and GPU load on iPhone. Device performance and appearance remain unverified.

## Bundled-only LUT selection

FrameEngine API v3 restricts lookup to plain resource stems in the main bundle. The native text parser, file picker, import action, file-backed selections and custom LUT paywall copy were removed. The catalogue is shared across access tiers. All 58 bundled profiles retain their IDs, favorites, intensity, preview and capture restrictions. Original remains available. The app performs no file migration or deletion. Offline source cubes and regeneration tools remain in the repository.

The application no longer depends on `expo-document-picker`. Favorites still use `expo-file-system`. A new iOS binary is required. TypeScript, lint and Swift syntax checks passed on Windows. The suite passed 199 tests with seven platform skips. Verify native compilation, a client upgrade with existing files and favorites, all 58 previews, premium capture restrictions and photo/video intensity on an iPhone.

## Internal TestFlight

Added the store-distributed testflight-internal profile, pre-install and pod guards, and a native StoreKit sandbox check. Production retains RevenueCat access rules. See RELEASE.md for device checks.

## Verification and blockers

### Internal iOS preflight and Qevrion

The [RevenueCat guide](REVENUECAT.md) covers the npm installation, Test Store, dashboard setup and implementation. The iOS display name is Qevrion. The existing bundle ID and EAS project are unchanged. Both React Native purchases packages are pinned to 11.1.1. The Qevrion entitlement and legacy Pro grant coexist. The hook presents the current offering via RevenueCat Paywalls, provides a restore fallback and opens Customer Center for paid users. The local Test Store key is debug-only and absent from the exported release Hermes bundle.

The linked EAS project resolved `testflight-internal` to store distribution with remote versioning, automatic increment, preview environment and FRAME_INTERNAL_PRO=1. No visible Apple public SDK key or privacy URL was found in preview or production. Verified internal sandbox access bypasses billing. Configure external products, entitlements, offering and Apple variables before testing real transactions.

Expo Doctor passed 20/20. Expo dependency checks, npm dependency tree, Apple and React Native autolinking, permission introspection, all 58 binary checks, TypeScript, lint, 26 Swift syntax parses and local iOS Metro export passed. The test suite passed 200 tests with seven platform skips. The picker remains absent. The CocoaPods CDN returned both HybridCommon specs at 20.16.0 and both RevenueCat specs at 5.105.0. Pod installation, signed archive contents, provisioning, native compilation and device purchases remain unverified. No EAS build was started.

Internal command from the project root: `npx eas-cli build --platform ios --profile testflight-internal`.

The refreshed controls use expo-symbols with expo-font. A new iOS binary is needed for native symbols and thumbnail changes. Check swipe selection, look/export agreement, low power behavior, landscape, VoiceOver and Reduce Motion on iPhone.

The internal iOS build failed resolving PurchasesHybridCommon 21.12.0. Pinned react-native-purchases 11.1.1 after verifying CocoaPods CDN availability for PurchasesHybridCommon 20.16.0 and RevenueCat 5.105.0. Recheck both podspecs before upgrading. Apple-side pod installation remains unverified.

Local checks cover TypeScript, ESLint, access separation, LUT integrity, Expo Doctor, dependency versions, iOS configuration, autolinking and Metro export. Windows syntax parsing cannot verify native compilation. See [release checks](RELEASE.md) for native, device, service and store requirements. Production readiness is unverified.
