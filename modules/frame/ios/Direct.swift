import AVFoundation
import UIKit

// Native movie capture preserves the source transfer function. Never feed these samples to Grade.
extension FrameView: AVCaptureFileOutputRecordingDelegate {
  func nativeModes(_ device: AVCaptureDevice) -> [String:AVCaptureColorSpace] {
    var modes = ["HDR":AVCaptureColorSpace.HLG_BT2020]
    if #available(iOS 17.0, *) { modes["Apple Log"] = .appleLog }
    return modes.filter { _, space in nativeFormat(device,space) != nil }
  }

  func nativeFormat(_ device:AVCaptureDevice,_ space:AVCaptureColorSpace) -> AVCaptureDevice.Format? {
    device.formats.first { f in
      let dims = f.formatDescription.dimensions
      return f.supportedColorSpaces.contains(space) && dims.width >= 1920 && dims.width <= 3840 &&
        CMFormatDescriptionGetMediaSubType(f.formatDescription) == kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange &&
        f.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= 30 && $0.maxFrameRate >= 30 }
    }
  }
  func switchMode(_ mode:String) {
    guard let d = device, movie == nil, !direct.isRecording, !capturing else { emit(["error":"Camera busy"]); return }
    if mode == "SDR" { configure(d.uniqueID); return }
    guard let space = nativeModes(d)[mode], let f = nativeFormat(d,space) else {
      emit(["error":"Unavailable format"]); return
    }
    session.beginConfiguration()
    session.automaticallyConfiguresCaptureDeviceForWideColor = false
    session.removeOutput(video)
    session.removeOutput(photos)
    do {
      guard session.canAddOutput(direct) else { throw EngineError.unavailable }
      session.addOutput(direct)
      try d.lockForConfiguration()
      d.activeFormat = f
      d.activeColorSpace = space
      if f.isVideoHDRSupported { d.automaticallyAdjustsVideoHDREnabled = false; d.isVideoHDREnabled = mode == "HDR" }
      let step = CMTime(value:1,timescale:30)
      d.activeVideoMinFrameDuration = step
      d.activeVideoMaxFrameDuration = step
      d.unlockForConfiguration()
      guard let conn = direct.connection(with:.video) else { throw EngineError.unavailable }
      let codec:AVVideoCodecType = mode == "HDR" ? .hevc : .proRes422
      guard direct.availableVideoCodecTypes.contains(codec) else { throw EngineError.unavailable }
      direct.setOutputSettings([AVVideoCodecKey:codec],for:conn)
      session.commitConfiguration()
      self.mode = mode
      DispatchQueue.main.async {
        let layer = AVCaptureVideoPreviewLayer(session:self.session)
        layer.videoGravity = .resizeAspect
        layer.frame = self.bounds
        self.layer.addSublayer(layer)
        self.directPreview = layer
        self.setNeedsLayout()
      }
      emit(["mode":mode])
    } catch {
      session.commitConfiguration()
      configure(d.uniqueID)
      emit(["error":"This camera cannot record that codec."])
    }
  }
  func toggleDirect() {
    if direct.isRecording { direct.stopRecording(); return }
    guard active, AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
      let mic = AVCaptureDevice.default(for:.audio),let input = try? AVCaptureDeviceInput(device:mic),
      session.canAddInput(input) else { emit(["error":"Microphone unavailable"]); return }
    session.addInput(input)
    microphone = input
    guard direct.connection(with:.audio) != nil else {
      detachAudio(); emit(["error":"Audio unavailable"]); return
    }
    if let connection = direct.connection(with:.video), connection.isVideoOrientationSupported { connection.videoOrientation = orientation }
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".mov")
    direct.startRecording(to:file,recordingDelegate:self)
  }
  func fileOutput(_ output:AVCaptureFileOutput,didStartRecordingTo fileURL:URL,from connections:[AVCaptureConnection]) {
    emit(["recording":true])
  }
  func fileOutput(_ output:AVCaptureFileOutput,didFinishRecordingTo fileURL:URL,
    from connections:[AVCaptureConnection],error:Error?) {
    queue.async {
      self.detachAudio()
      if error == nil || (error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool == true {
        self.emit(["file":fileURL.absoluteString])
      } else { self.emit(["error":"Native recording failed"]) }
    }
  }
}
