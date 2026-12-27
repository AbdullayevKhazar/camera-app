# FrameEngine zoom · Phase 05.6.2A

## Production path

The camera uses the same FrameEngine view, active AVCaptureDevice and frame.session queue for both numerical controls and pinch. VisionCamera still supplies discovery. The development showcase supplies no production values. A new iOS client is required for the zoom command and onZoom events.

- [Zoom.swift](modules/frame/ios/Zoom.swift) observes device limits, display conversion, format, connection availability, applied factor and ramp status. [ZoomPolicy.swift](modules/frame/ios/ZoomPolicy.swift) owns effective range checks and the bounded pinch input.
- Version 1 snapshots carry cameraID, generation, sequence, origin, final, factor, min, max, multiplier when verified, optical, ramp and duringRecording. An invalidation omits the factor and limits. The camera ID and generation identify a target within one native view. Sequence numbers reject reordered events.
- Pausing delivery tears down observations and invalidates pending input and ramp samples. Session reconciliation rebinds after switching, format changes, interruptions and foreground recovery. Direct modes invalidate the SDR source. Live capability changes create a new generation.
- [zoom.ts](src/features/camera/zoom/zoom.ts) exposes a ZoomSource only with a verified conversion and adjustable range. The screen subscribes to source replacement. The numeric readout and wheel subscribe directly to confirmed values.

## Units and controls

On iOS 18 or newer, use Apple's [display multiplier](https://developer.apple.com/documentation/avfoundation/avcapturedevice/displayvideozoomfactormultiplier). Multiply the native factor by it for display and divide the display value by it for commands. The effective maximum is the smaller of the device and active format limits. Only the uncropped native base of an identified single wide, ultra-wide or telephoto camera is marked optical. Virtual switch thresholds are omitted.

Tap a preset for a ramp or immediate change with Reduce Motion. Hold and drag for the logarithmic wheel. Named buttons switch physical cameras explicitly when idle. Older iOS, fixed ranges and missing conversions keep the named selector where multiple lenses exist. Native pinch can still use a valid adjustable range without a display conversion.

## Synchronization and recording

The command takes cameraID, generation, native factor and drag, preset or ramp intent. The bridge holds one in-flight command and one latest pending value. Failed commands reset the gesture to the last confirmed factor. Swift checks the live camera, session, configuration and recording eligibility under session queue ownership, clamps within a configuration lock and cancels obsolete ramps. Preset events do not cause crossing haptics.

The existing pinch recognizer multiplies unsent scale increments and retains the terminal sample. Tap requires pinch recognition to fail. The session schedules one pinch drain at a time. A ramp has at most one delayed sample outstanding, targeting 30 updates per second with completion reported separately. No camera frames cross the bridge.

Recording zoom requires an active enabled SDR video connection and an adjustable range. The recording interface retains only the supported numeric selector, without physical lens changes or zoom haptics. Direct HDR and Apple Log have no zoom interaction. No zoom command rebuilds the graph or changes recording settings.

## Verification

Run `npm test`, `npm run typecheck` and `npm run lint`. The JS tests exercise conversion, bounded dispatch, stale generations, final delivery and recording policy. Native source checks cover the recognizers, queue, configuration lock, ramp cancellation and session integration. [ZoomChecks.swift](tests/ZoomChecks.swift) runs the device-independent policy when a Swift interpreter is present.

On a rebuilt iPhone client, test front, rear and virtual cameras, physical switching, older iOS fallback, clamp reversals, simultaneous touches, immediate preset reversal, drag and pinch takeover, VoiceOver, Reduce Motion and recording controls. Compare the displayed value with the actual factor after format changes, interruptions and recovery. Inspect saved SDR framing, audio sync, timestamps, duration, FPS and dimensions. Confirm HDR and Apple Log remain unchanged. Check queue latency, thermal load and haptics on hardware.
