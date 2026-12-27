import AVFoundation
import ExpoModulesCore

final class PendingControl {
  let promise: Promise?
  var targets = [String:Double]()
  init(promise: Promise?) { self.promise = promise }
}

extension FrameView {
  func formats(_ d: AVCaptureDevice) -> [String: AVCaptureDevice.Format] {
    var result = [String:AVCaptureDevice.Format]()
    for f in d.formats where f.supportedColorSpaces.contains(.sRGB) && !f.isVideoBinned {
      let size = f.formatDescription.dimensions
      guard size.width >= 1280, size.width <= 3840,
        CMFormatDescriptionGetMediaSubType(f.formatDescription) == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange else { continue }
      for fps in [24,25,30,60] where f.videoSupportedFrameRateRanges.contains(where:{
        $0.minFrameRate <= Double(fps) && $0.maxFrameRate >= Double(fps)
      }) {
        result["\(size.width)×\(size.height) · \(fps)"] = f
      }
    }
    return result
  }

  private func kelvin(_ d: AVCaptureDevice) -> Double? {
    guard d.isLockingWhiteBalanceWithCustomDeviceGainsSupported else { return nil }
    let gains = d.deviceWhiteBalanceGains
    guard [gains.redGain,gains.greenGain,gains.blueGain].allSatisfy({
      $0.isFinite && $0 >= 1 && $0 <= d.maxWhiteBalanceGain
    }) else { return nil }
    let value = Double(d.temperatureAndTintValues(for:gains).temperature)
    return value.isFinite && value > 0 ? value : nil
  }

  private func limits(_ d: AVCaptureDevice) -> [String:[Double]] {
    var limits = [String:[Double]]()
    let f = d.activeFormat
    if d.isExposureModeSupported(.custom) {
      limits["ISO"] = [Double(f.minISO),Double(f.maxISO),Double(d.iso)]
      limits["Shutter ms"] = [f.minExposureDuration.seconds*1000,min(f.maxExposureDuration.seconds,d.activeVideoMaxFrameDuration.seconds)*1000,d.exposureDuration.seconds*1000]
    }
    if d.isLockingFocusWithCustomLensPositionSupported { limits["Focus"] = [0,1,Double(d.lensPosition)] }
    if let value = kelvin(d) { limits["Kelvin"] = [2500,9000,value] }
    if d.maxExposureTargetBias > d.minExposureTargetBias {
      limits["EV"] = [Double(d.minExposureTargetBias),Double(d.maxExposureTargetBias),Double(d.exposureTargetBias)]
    }
    return limits.filter { $0.value.allSatisfy(\.isFinite) && $0.value[0] < $0.value[1] }
  }

  func capabilities(_ d:AVCaptureDevice) {
    emitConfiguration(["mode":mode,"modes":nativeModes(d).keys.sorted(),"configured":true,"selectedFormat":selectedFormat ?? "","limits":limits(d),"formats":formats(d).keys.sorted(),"torch":d.hasTorch,
          "flash":d.hasFlash && photos.supportedFlashModes.contains(.on)])
  }

  private func channel(_ key: String) -> String {
    key == "ISO" || key == "Shutter ms" ? "Exposure" : key
  }

  // A sample of current hardware values, never the requested targets. A custom
  // exposure command changes ISO and duration together, so report both.
  func publishControls(_ d: AVCaptureDevice, readback: [String:[Double]]? = nil) {
    guard canCapture, mode == "SDR" else { return }
    let ranges = readback ?? limits(d)
    let applied = ranges.filter { pendingControls[channel($0.key)] == nil }.mapValues { $0[2] }
    let snapshot: [String:Any] = ["cameraID":d.uniqueID,"generation":generation.uuidString,
      "applied":applied,"custom":d.exposureMode == .custom,"torch":d.torchMode == .on,
      "bias":ranges["EV"] ?? []]
    emitConfiguration(["controls":snapshot])
  }

  func cancelControls() {
    for item in pendingControls.values { item.promise?.resolve(false) }
    pendingControls.removeAll()
  }

  func adjust(_ camera: String, _ token: String, _ key: String, _ value: Double, _ promise: Promise) {
    dispatchPrecondition(condition:.onQueue(queue))
    guard canCapture, mode == "SDR", let d = device, camera == d.uniqueID, token == generation.uuidString else {
      promise.reject("CONTROL","Control unavailable"); return
    }
    guard !accessResetPending, key == "Auto" || key == "Torch" || proActive,
          recording == nil, directURL == nil, !finishing, !capturing, value.isFinite else {
      publishControls(d)
      promise.reject("CONTROL","Control unavailable"); return
    }
    do {
      if key.contains(" · ") {
        transitionSession(.configuring)
        pauseDelivery()
        session.beginConfiguration()
        defer {
          session.commitConfiguration()
          reconcileSession()
        }
        try applyFormat(key,to:d)
        selectedFormat = key
        capabilities(d)
        promise.resolve(true)
        return
      }
      try applyControl(key,value,to:d,promise:promise)
    } catch {
      publishControls(d)
      promise.reject("CONTROL","Control unavailable")
    }
  }

  func applyFormat(_ key: String, to d: AVCaptureDevice) throws {
    guard let format = formats(d)[key], let rate = Int32(key.components(separatedBy:" · ").last ?? "") else {
      throw EngineError.unavailable
    }
    try d.lockForConfiguration()
    defer { d.unlockForConfiguration() }
    d.activeFormat = format
    d.activeColorSpace = .sRGB
    let time = CMTime(value:1,timescale:rate)
    d.activeVideoMinFrameDuration = time
    d.activeVideoMaxFrameDuration = time
  }

  func restoreControls(_ d: AVCaptureDevice) {
    if let savedZoom, savedZoom.isFinite, (try? d.lockForConfiguration()) != nil {
      defer { d.unlockForConfiguration() }
      let minimum = max(1,d.minAvailableVideoZoomFactor)
      let maximum = min(d.maxAvailableVideoZoomFactor,d.activeFormat.videoMaxZoomFactor)
      if minimum <= maximum {
        if d.isRampingVideoZoom { d.cancelVideoZoomRamp() }
        d.videoZoomFactor = min(maximum,max(minimum,savedZoom))
      }
    }

    guard mode == "SDR" else { return }
    for key in ["EV","ISO","Shutter ms","Focus","Kelvin","Torch"] {
      if key == "Shutter ms" && manualValues["ISO"] != nil { continue }
      if let value = manualValues[key] {
        do { try applyControl(key,value,to:d) }
        catch { manualValues.removeValue(forKey:key) }
      }
    }
  }

  func applyControl(_ key: String, _ value: Double, to d: AVCaptureDevice, promise: Promise? = nil) throws {
    try d.lockForConfiguration()
    defer { d.unlockForConfiguration() }
    let group = channel(key)
    let request = PendingControl(promise:promise)
    let token = generation
    let completion: (CMTime) -> Void = { [weak self, weak d, weak request] _ in
      guard let self, let d, let request else { return }
      self.queue.async {
        self.settleControl(key,device:d,request:request,generation:token)
      }
    }
    switch key {
    case "ISO","Shutter ms":
      guard d.isExposureModeSupported(.custom) else { throw EngineError.unavailable }
      let format = d.activeFormat
      let previous = pendingControls[group]?.targets ?? manualValues
      let iso = min(format.maxISO,max(format.minISO,key == "ISO" ? Float(value) : Float(previous["ISO"] ?? Double(d.iso))))
      let duration = key == "ISO" ? (previous["Shutter ms"].map { $0/1000 } ?? d.exposureDuration.seconds) : value/1000
      let maxSeconds = min(format.maxExposureDuration.seconds,d.activeVideoMaxFrameDuration.seconds)
      guard duration.isFinite, maxSeconds.isFinite, maxSeconds >= format.minExposureDuration.seconds else { throw EngineError.unavailable }
      let seconds = max(format.minExposureDuration.seconds,min(maxSeconds,duration))
      request.targets = ["ISO":Double(iso),"Shutter ms":seconds*1000]
      focusState.priorExposure = nil
      let requested = CMTime(seconds:seconds,preferredTimescale:1000000000)
      let time = max(format.minExposureDuration,min(format.maxExposureDuration,d.activeVideoMaxFrameDuration,requested))
      d.setExposureModeCustom(duration:time,iso:iso,completionHandler:completion)
    case "Focus" where d.isLockingFocusWithCustomLensPositionSupported:
      focusState.priorFocus = nil
      d.setFocusModeLocked(lensPosition:Float(min(1,max(0,value))),completionHandler:completion)
    case "EV":
      guard d.exposureMode != .custom, pendingControls["Exposure"] == nil,
            d.minExposureTargetBias < d.maxExposureTargetBias else { throw EngineError.unavailable }
      d.setExposureTargetBias(min(d.maxExposureTargetBias,max(d.minExposureTargetBias,Float(value))),completionHandler:completion)
    case "Kelvin" where d.isLockingWhiteBalanceWithCustomDeviceGainsSupported:
      var g = d.deviceWhiteBalanceGains(for:.init(temperature:Float(min(9000,max(2500,value))),tint:0))
      guard g.redGain.isFinite, g.greenGain.isFinite, g.blueGain.isFinite else { throw EngineError.unavailable }
      func clip(_ x:Float)->Float { min(d.maxWhiteBalanceGain,max(1,x)) }
      g.redGain = clip(g.redGain)
      g.blueGain = clip(g.blueGain)
      g.greenGain = clip(g.greenGain)
      d.setWhiteBalanceModeLocked(with:g,completionHandler:completion)
    case "Torch" where d.isTorchAvailable:
      let mode: AVCaptureDevice.TorchMode = value > 0 ? .on : .off
      guard d.isTorchModeSupported(mode) else { throw EngineError.unavailable }
      d.torchMode = mode
      manualValues[key] = d.torchMode == .on ? 1 : 0
      publishControls(d)
      promise?.resolve(true)
      return
    case "Auto":
      cancelControls()
      focusState.stopObserving()
      focusState.priorFocus = nil
      focusState.priorExposure = nil
      focusState.target = nil
      manualValues = manualValues.filter { $0.key == "Torch" }
      if d.isFocusModeSupported(.continuousAutoFocus) { d.focusMode = .continuousAutoFocus }
      else if d.isFocusModeSupported(.autoFocus) { d.focusMode = .autoFocus }
      if d.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) { d.whiteBalanceMode = .continuousAutoWhiteBalance }
      else if d.isWhiteBalanceModeSupported(.autoWhiteBalance) { d.whiteBalanceMode = .autoWhiteBalance }
      if d.isExposureModeSupported(.continuousAutoExposure) { d.exposureMode = .continuousAutoExposure }
      else if d.isExposureModeSupported(.autoExpose) { d.exposureMode = .autoExpose }
      d.setExposureTargetBias(0,completionHandler:completion)
    default: throw EngineError.unavailable
    }
    pendingControls.updateValue(request,forKey:group)?.promise?.resolve(false)
    // A device can disappear before AVFoundation invokes a completion.
    queue.asyncAfter(deadline:.now()+2) { [weak self, weak d, weak request] in
      guard let self, let d, let request else { return }
      self.settleControl(key,device:d,request:request,generation:token,timeout:true)
    }
  }

  private func settleControl(_ key: String, device d: AVCaptureDevice, request: PendingControl,
                             generation token: UUID, timeout: Bool = false) {
    guard pendingControls[channel(key)] === request else { return }
    pendingControls.removeValue(forKey:channel(key))
    guard token == generation, device === d, canCapture, mode == "SDR" else {
      request.promise?.resolve(false)
      return
    }
    let current = limits(d)
    let confirmed: Bool
    switch key {
    case "ISO","Shutter ms":
      confirmed = d.exposureMode == .custom && current["ISO"] != nil && current["Shutter ms"] != nil
      if confirmed {
        manualValues["ISO"] = current["ISO"]?[2]
        manualValues["Shutter ms"] = current["Shutter ms"]?[2]
      }
    case "Auto":
      confirmed = d.exposureMode != .custom
      capabilities(d)
    default:
      confirmed = current[key] != nil && (key != "Focus" || d.focusMode == .locked) &&
        (key != "Kelvin" || d.whiteBalanceMode == .locked)
      if confirmed { manualValues[key] = current[key]?[2] }
    }
    publishControls(d,readback:current)
    if key != "EV" { publishFocus() }
    if confirmed && !timeout { request.promise?.resolve(true) }
    else { request.promise?.reject("CONTROL","Control not confirmed") }
  }
}
