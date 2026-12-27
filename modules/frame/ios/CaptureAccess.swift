import AVFoundation

// FrameEngine owns the committed look, which can differ from the highlighted
// reel item during an asynchronous switch. Pin the free resources at this
// boundary too. The catalog test checks every entry against the shipped stems.
enum CaptureAccess {
  static let free: [String:String] = [
    "Cinema 35":"Cinema 35",
    "Tokyo Night":"Tokyo Night",
    "soft-portrait-a":"frame-soft-portrait-a-v1-dd251818a735053e",
    "cinema-35":"frame-cinema-35-v1-baefec7fd1808f31",
    "golden-hour":"frame-golden-hour-v1-7c8aa577fedf44c4",
    "chrome-classic":"frame-chrome-classic-v1-4f39fad7fb44a8b8",
    "tokyo-night":"frame-tokyo-night-v1-9d72f4302c6aa933",
    "noir-classic":"frame-noir-classic-v1-ea283175f43f027d"
  ]
}

extension FrameView {
  // Session queue only. The existing RevenueCat/internal decision is supplied
  // with the settings. Recheck the deadline even if JS timers are suspended.
  var proActive: Bool { proUntil > Date().timeIntervalSince1970 * 1000 }

  var captureAuthorized: Bool {
    guard !accessResetPending else { return false }
    if proActive { return true }
    // A positive but expired deadline means the downgrade hasn't arrived yet.
    guard proUntil == 0, mode == "SDR", selectedFormat == nil,
          pendingControls["Auto"] == nil, device?.exposureMode != .custom else { return false }
    return grade.appliedID.isEmpty || CaptureAccess.free[grade.appliedID] != nil
  }

  func applySettings(_ values: [String:Double]) {
    dispatchPrecondition(condition:.onQueue(queue))
    var options = values
    let previous = proUntil
    let deadline = options.removeValue(forKey:"proUntil") ?? 0
    proUntil = deadline.isFinite && deadline > 0 ? deadline : 0
    let granted = proActive
    if !granted {
      options = options.filter { ["flash","mix","keep","compare"].contains($0.key) }
    }
    grade.options = options
    guard previous > 0, !granted else { return }
    let manual = manualValues.keys.contains { $0 != "Torch" } || !pendingControls.isEmpty
    guard manual || device?.exposureMode == .custom || selectedFormat != nil || mode != "SDR" else { return }
    accessResetPending = true
    // A running or finishing recording owns its graph until completion.
    if !captureInProgress { reconcileSession() }
  }

  var captureInProgress: Bool {
    recording != nil || directURL != nil || finishing || capturing
  }

  func prepareFreeConfiguration() {
    cancelControls()
    manualValues = manualValues.filter { $0.key == "Torch" }
    selectedFormat = nil
    modeBeforeSwitch = nil
    mode = "SDR"
    rebuild = true
  }
}
