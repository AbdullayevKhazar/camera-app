# Focus and exposure after Phase 04.6

## Production SDR behavior after audit issues #5 and #9

- FrameEngine owns the only production tap, 500 ms hold and pinch recognizers. Taps request single autofocus and point exposure metering on supported axes. Manual lens position and custom ISO or shutter duration take precedence. A hold requests each eligible lock independently. Tap again or use the lock indicator to restore only the temporary modes and metering points. Changing a manual axis releases that axis from the temporary lock.
- The native overlay data comes from the oriented sample dimensions and aspect-fit rectangle in preview-local points. Swift rejects letterboxing and maps the connection's actual mirroring and orientation once. Camera ID, configuration generation and preview epoch protect actions across switches and layout changes. The development example retains its simulated gesture path.
- The combined indicator requires two confirmed locked modes with neither axis adjusting. A partial result shows only AF or AE. A point reticle indicates an accepted request. Focus convergence alone cannot establish that the intended subject is sharp. VoiceOver can request an eligible center lock and unlock it.
- SDR recording retains eligible tap autofocus and the existing native pinch. New point metering, lock changes and manual commands are unavailable during recording. HDR and Apple Log touch controls remain unavailable pending separate preview-layer validation.
- Manual commands are scoped to the active camera and generation. Device completions return to the session queue. Pending commands are superseded per control, with one channel for the coupled ISO and shutter values. Settled hardware readbacks drive both EV controls and the manual dials. Kelvin is derived from actual device gains. Superseded or obsolete callbacks cannot publish requested values. Rejection and timeout leave the UI on the last available readback.

Rebuild the native client before using the new adjustment and focus APIs.

## Device checks

Check front and rear cameras, letterboxing, corners, both landscape directions, rotation while recording, repeated taps, pinch and slider conflicts, manual controls, rapid release followed by capture, hardware interruptions, Reduce Motion and VoiceOver. Check manual focus plus AE-only hold and custom exposure plus AF-only hold. Verify that unlock leaves independent settings intact. Compare captured exposure and sharpness in saved media independently. Verify recording duration, frame rate and sync.
