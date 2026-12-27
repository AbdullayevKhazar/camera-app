import AVFoundation
import UIKit
import UIKit.UIGestureRecognizerSubclass

final class FocusTap: UITapGestureRecognizer {
  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard (event.allTouches?.count ?? touches.count) == 1 else { state = .failed; return }
    super.touchesBegan(touches,with:event)
  }
}

// A hold must never win against a two-finger zoom. Waiting for pinch failure
// here would delay a one-finger hold until the finger lifted.
final class FocusHold: UILongPressGestureRecognizer {
  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    if (event.allTouches?.count ?? touches.count) > 1 {
      state = state == .possible ? .failed : .cancelled
      return
    }
    super.touchesBegan(touches,with:event)
  }

  override func canPrevent(_ other: UIGestureRecognizer) -> Bool {
    other is UIPinchGestureRecognizer ? false : super.canPrevent(other)
  }
}

// Only frame.session accesses these fields. Retain ownership separately for
// each axis so a later manual adjustment can take over just that axis.
final class FocusState {
  var viewSize = CGSize.zero
  var imageSize = CGSize.zero
  var target: CGPoint?
  var serial = 0
  var priorFocus: (AVCaptureDevice.FocusMode,CGPoint)?
  var priorExposure: (AVCaptureDevice.ExposureMode,CGPoint)?
  var ownsLock: Bool { priorFocus != nil || priorExposure != nil }
  var observers: [NSKeyValueObservation] = []
  var changes: DispatchSourceUserDataOr?
  var expiry: DispatchWorkItem?

  func stopObserving() {
    observers.removeAll()
    changes?.cancel()
    changes = nil
    expiry?.cancel()
    expiry = nil
  }

  var rect: CGRect {
    guard imageSize.width > 0, imageSize.height > 0, viewSize.width > 0, viewSize.height > 0 else { return .zero }
    return AVMakeRect(aspectRatio:imageSize,insideRect:CGRect(origin:.zero,size:viewSize))
  }
}

extension FrameView {
  private func focusPolicy(_ d: AVCaptureDevice) -> FocusPolicy {
    FocusPolicy(manualFocus:manualValues["Focus"] != nil || pendingControls["Focus"] != nil,
      customExposure:d.exposureMode == .custom || pendingControls["Exposure"] != nil,
      recording:recording != nil,
      pointFocus:d.isFocusPointOfInterestSupported && d.isFocusModeSupported(.autoFocus),
      pointExposure:d.isExposurePointOfInterestSupported &&
        (d.isExposureModeSupported(.continuousAutoExposure) || d.isExposureModeSupported(.autoExpose)),
      canLockFocus:d.isFocusModeSupported(.locked),
      canLockExposure:d.isExposureModeSupported(.locked) && d.isExposureModeSupported(.autoExpose))
  }

  private func observeFocus(_ d: AVCaptureDevice) {
    focusState.stopObserving()
    let token = generation, serial = focusState.serial
    let changes = DispatchSource.makeUserDataOrSource(queue:queue)
    focusState.changes = changes
    changes.setEventHandler { [weak self, weak d] in
      guard let self, let d, self.generation == token, self.focusState.serial == serial,
            self.device === d, self.canCapture else { return }
      let state = self.focusState
      guard state.ownsLock || state.target != nil else { return }
      // Some devices finish a one-shot adjustment without reporting a mode
      // change. Only freeze after the device reports the settling edge.
      let flags = state.changes?.data ?? 0
      if state.ownsLock, self.recording == nil, !self.finishing, !self.capturing,
         flags & 6 != 0, (try? d.lockForConfiguration()) != nil {
        defer { d.unlockForConfiguration() }
        if flags & 2 != 0, state.priorFocus != nil, !d.isAdjustingFocus, d.focusMode == .autoFocus {
          d.focusMode = .locked
        }
        if flags & 4 != 0, state.priorExposure != nil, !d.isAdjustingExposure, d.exposureMode == .autoExpose {
          d.exposureMode = .locked
        }
      }
      if d.focusMode != .locked && d.focusMode != .autoFocus { state.priorFocus = nil }
      if d.exposureMode != .locked && d.exposureMode != .autoExpose { state.priorExposure = nil }
      self.publishFocus()
      if flags & 6 != 0, self.recording == nil { self.publishControls(d) }
      if !state.ownsLock && state.target == nil { state.stopObserving() }
    }
    changes.resume()
    func observe<Value>(_ key: KeyPath<AVCaptureDevice,Value>, settled: UInt = 1) {
      focusState.observers.append(d.observe(key,options:[.old,.new]) { _,change in
        let ended = (change.oldValue as? Bool) == true && (change.newValue as? Bool) == false
        changes.or(data:ended ? settled : 1)
      })
    }
    observe(\.focusMode)
    observe(\.exposureMode)
    observe(\.isAdjustingFocus,settled:2)
    observe(\.isAdjustingExposure,settled:4)
  }

  func invalidateFocus() {
    focusState.stopObserving()
    if focusState.ownsLock, let d = device, (try? d.lockForConfiguration()) != nil {
      defer { d.unlockForConfiguration() }
      restoreMetering(d)
    }
    focusState.priorFocus = nil
    focusState.priorExposure = nil
    focusState.target = nil
  }

  // Caller holds the configuration lock. Do not reset bias, WB, manual lens
  // position or custom shutter/ISO when releasing a temporary point lock.
  private func restoreMetering(_ d: AVCaptureDevice, onlyPending: Bool = false) {
    if let (mode,point) = focusState.priorFocus, !onlyPending || d.focusMode != .locked {
      if d.isFocusPointOfInterestSupported { d.focusPointOfInterest = point }
      if d.isFocusModeSupported(mode) { d.focusMode = mode }
      focusState.priorFocus = nil
    }
    if let (mode,point) = focusState.priorExposure, !onlyPending || d.exposureMode != .locked {
      if d.isExposurePointOfInterestSupported { d.exposurePointOfInterest = point }
      if d.isExposureModeSupported(mode) { d.exposureMode = mode }
      focusState.priorExposure = nil
    }
  }

  func focusAction(_ action: FocusAction, point: CGPoint?) -> Bool {
    dispatchPrecondition(condition:.onQueue(queue))
    guard canCapture, mode == "SDR", !capturing, !finishing, !zoom.pinching,
          let d = device, let connection = video.connection(with:.video),
          connection.isActive, connection.isEnabled, previewEpoch != nil else { return false }
    let state = focusState
    let rect = state.rect
    let p = point ?? CGPoint(x:rect.midX,y:rect.midY)
    let rotation: FocusPolicy.Rotation
    switch orientation {
    case .landscapeRight: rotation = .right
    case .landscapeLeft: rotation = .left
    case .portraitUpsideDown: rotation = .upsideDown
    default: rotation = .portrait
    }
    guard let sensor = FocusPolicy.sensor(p,in:rect,rotation:rotation,mirrored:connection.isVideoMirrored),
          (try? d.lockForConfiguration()) != nil else { return false }
    defer { d.unlockForConfiguration() }
    noteInteraction()
    if action == .unlock || state.ownsLock {
      guard action != .lock, recording == nil, state.ownsLock else { return false }
      state.stopObserving()
      restoreMetering(d)
      state.target = nil
      publishFocus()
      return true
    }
    let policy = focusPolicy(d)
    let hold = action == .lock
    let focus = hold ? policy.lockFocus : policy.focus
    let exposure = hold ? policy.lockExposure : policy.exposure
    guard focus || exposure else { return false }
    state.serial += 1
    state.target = p
    observeFocus(d)
    if focus {
      if hold {
        // A previous single tap can leave AF at .locked without a manual
        // lens position. Releasing a hold should re-enable automatic focus.
        let prior: AVCaptureDevice.FocusMode = d.focusMode == .locked && d.isFocusModeSupported(.continuousAutoFocus)
          ? .continuousAutoFocus : d.focusMode
        state.priorFocus = (prior,d.focusPointOfInterest)
      }
      d.focusPointOfInterest = sensor
      d.focusMode = .autoFocus
    }
    if exposure {
      if hold { state.priorExposure = (d.exposureMode,d.exposurePointOfInterest) }
      d.exposurePointOfInterest = sensor
      d.exposureMode = hold || !d.isExposureModeSupported(.continuousAutoExposure) ? .autoExpose : .continuousAutoExposure
    }
    // Single-shot AF/AE transition to locked independently. Never infer lock
    // from a timer. Release a non-converging axis without undoing its sibling.
    let token = generation, serial = state.serial
    let expiry = DispatchWorkItem { [weak self, weak d] in
      guard let self, let d, self.device === d, self.generation == token,
            self.focusState.serial == serial, self.canCapture else { return }
      if self.focusState.ownsLock, self.recording == nil, !self.capturing, !self.finishing,
         (try? d.lockForConfiguration()) != nil {
        defer { d.unlockForConfiguration() }
        self.restoreMetering(d,onlyPending:true)
      }
      if !self.focusState.ownsLock {
        self.focusState.stopObserving()
        self.focusState.target = nil
      }
      self.publishFocus()
    }
    state.expiry = expiry
    queue.asyncAfter(deadline:.now()+2.5,execute:expiry)
    publishFocus()
    return true
  }

  func publishFocus() {
    guard canCapture, mode == "SDR", let d = device, let epoch = previewEpoch else { return }
    let state = focusState, rect = state.rect
    guard !rect.isEmpty else { return }
    let policy = focusPolicy(d)
    var snapshot: [String:Any] = [
      "cameraID":d.uniqueID,"generation":generation.uuidString,"epoch":epoch.uuidString,
      "frame":["x":rect.minX,"y":rect.minY,"width":rect.width,"height":rect.height],
      "bounds":["width":state.viewSize.width,"height":state.viewSize.height],
      "pointFocus":policy.focus,"pointExposure":policy.exposure,
      "lockFocus":policy.lockFocus,"lockExposure":policy.lockExposure,
      "recording":recording != nil,"serial":state.serial,
      "manualFocus":manualValues["Focus"] != nil,"customExposure":d.exposureMode == .custom,
      "focus":state.priorFocus != nil && d.focusMode == .locked && !d.isAdjustingFocus,
      "exposure":state.priorExposure != nil && d.exposureMode == .locked && !d.isAdjustingExposure,
      "focusing":d.isAdjustingFocus,"metering":d.isAdjustingExposure
    ]
    if let p = state.target { snapshot["point"] = ["x":p.x,"y":p.y] }
    emitConfiguration(["focus":snapshot])
  }
}
