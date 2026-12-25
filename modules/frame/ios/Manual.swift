import AVFoundation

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
  func capabilities(_ d:AVCaptureDevice) {
    var limits = [String:[Double]]()
    let f = d.activeFormat
    if d.isExposureModeSupported(.custom) {
      limits["ISO"] = [Double(f.minISO),Double(f.maxISO),Double(d.iso)]
      limits["Shutter ms"] = [f.minExposureDuration.seconds*1000,min(f.maxExposureDuration.seconds,d.activeVideoMaxFrameDuration.seconds)*1000,d.exposureDuration.seconds*1000]
    }
    if d.isLockingFocusWithCustomLensPositionSupported { limits["Focus"] = [0,1,Double(d.lensPosition)] }
    if d.isLockingWhiteBalanceWithCustomDeviceGainsSupported { limits["Kelvin"] = [2500,9000,5000] }
    if d.maxExposureTargetBias > d.minExposureTargetBias {
      limits["EV"] = [Double(d.minExposureTargetBias),Double(d.maxExposureTargetBias),Double(d.exposureTargetBias)]
    }
    emit(["mode":"SDR","modes":nativeModes(d).keys.sorted(),"ready":true,"limits":limits,"formats":formats(d).keys.sorted(),"torch":d.hasTorch,
          "flash":d.hasFlash && photos.supportedFlashModes.contains(.on)])
  }
  func adjust(_ key:String,_ value:Double) throws {
    guard let d = device, movie == nil, !capturing, value.isFinite else { throw EngineError.unavailable }
    if let format = formats(d)[key], let rate = Int32(key.components(separatedBy:" · ").last ?? "") {
      session.beginConfiguration()
      defer { session.commitConfiguration() }
      try d.lockForConfiguration()
      defer { d.unlockForConfiguration() }
      d.activeFormat = format
      d.activeColorSpace = .sRGB
      let time = CMTime(value:1,timescale:rate)
      d.activeVideoMinFrameDuration = time
      d.activeVideoMaxFrameDuration = time
      capabilities(d)
      return
    }
    try d.lockForConfiguration()
    defer { d.unlockForConfiguration() }
    switch key {
    case "ISO","Shutter ms":
      guard d.isExposureModeSupported(.custom) else { throw EngineError.unavailable }
      let format = d.activeFormat
      let iso = min(format.maxISO,max(format.minISO,key == "ISO" ? Float(value) : d.iso))
      let seconds = max(format.minExposureDuration.seconds,min(format.maxExposureDuration.seconds,
        d.activeVideoMaxFrameDuration.seconds,key == "ISO" ? d.exposureDuration.seconds : value/1000))
      d.setExposureModeCustom(duration:CMTime(seconds:seconds,preferredTimescale:1000000000),iso:iso,completionHandler:nil)
    case "Focus" where d.isLockingFocusWithCustomLensPositionSupported:
      d.setFocusModeLocked(lensPosition:Float(min(1,max(0,value))),completionHandler:nil)
    case "EV":
      d.setExposureTargetBias(min(d.maxExposureTargetBias,max(d.minExposureTargetBias,Float(value))),completionHandler:nil)
    case "Kelvin" where d.isLockingWhiteBalanceWithCustomDeviceGainsSupported:
      var g = d.deviceWhiteBalanceGains(for:.init(temperature:Float(value),tint:0))
      func clip(_ x:Float)->Float { min(d.maxWhiteBalanceGain,max(1,x)) }
      g.redGain = clip(g.redGain)
      g.blueGain = clip(g.blueGain)
      g.greenGain = clip(g.greenGain)
      d.setWhiteBalanceModeLocked(with:g,completionHandler:nil)
    case "Torch" where d.isTorchAvailable: d.torchMode = value > 0 ? .on : .off
    case "Auto":
      if d.isFocusModeSupported(.continuousAutoFocus) { d.focusMode = .continuousAutoFocus }
      if d.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) { d.whiteBalanceMode = .continuousAutoWhiteBalance }
      if d.isExposureModeSupported(.continuousAutoExposure) { d.exposureMode = .continuousAutoExposure }
      d.setExposureTargetBias(0,completionHandler:nil)
      capabilities(d)
    default: throw EngineError.unavailable
    }
  }
}
