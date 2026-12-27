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
  func switchMode(_ requested: String) {
    guard canCapture, !accessResetPending, requested == "SDR" || proActive,
          let d = device, recording == nil, !finishing, directURL == nil, !capturing else {
      emit(["error":"Camera busy"]); return
    }
    guard requested != mode else { emitConfiguration(["mode":mode]); return }
    guard requested == "SDR" || nativeModes(d)[requested] != nil else {
      emit(["error":"Unavailable format"]); return
    }
    modeBeforeSwitch = mode
    mode = requested
    rebuild = true
    reconcileSession()
  }

  // Called inside the session queue's single configuration transaction.
  func configureDirect(_ d: AVCaptureDevice) throws {
    guard let space = nativeModes(d)[mode], let f = nativeFormat(d,space) else {
      throw EngineError.unavailable
    }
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
  }

  func startDirect() throws {
    guard !direct.isRecording, let video = direct.connection(with:.video),
          video.isEnabled, video.isActive else { throw RecordingError("Recording unavailable") }
    guard AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
      let mic = AVCaptureDevice.default(for:.audio),let input = try? AVCaptureDeviceInput(device:mic),
      session.canAddInput(input) else { throw RecordingError("Microphone unavailable") }
    session.addInput(input)
    microphone = input
    guard direct.connection(with:.audio) != nil else { throw RecordingError("Audio unavailable") }
    if video.isVideoOrientationSupported { video.videoOrientation = orientation }
    let files = try CaptureInbox(video:true)
    directFiles = files
    direct.minFreeDiskSpaceLimit = 64 * 1024 * 1024
    protectRecording()
    direct.startRecording(to:files.main,recordingDelegate:self)
  }
  // A stop can arrive before the delegate confirms startup. Keep the URL
  // reserved until didFinish, even after isRecording becomes false.
  func stopDirect() {
    dispatchPrecondition(condition:.onQueue(queue))
    guard directURL != nil, !finishing, let id = takes.current else { return }
    finishing = true
    emit(["recordingID":id,"finishing":true])
    if direct.isRecording { direct.stopRecording() }
  }

  func fileOutput(_ output:AVCaptureFileOutput,didStartRecordingTo fileURL:URL,from connections:[AVCaptureConnection]) {
    queue.async {
      guard self.directURL?.lastPathComponent == fileURL.lastPathComponent, let id = self.takes.current else { return }
      if self.finishing {
        if self.direct.isRecording { self.direct.stopRecording() }
      } else { self.emit(["recordingID":id,"recording":true]) }
    }
  }
  func fileOutput(_ output:AVCaptureFileOutput,didFinishRecordingTo fileURL:URL,
    from connections:[AVCaptureConnection],error:Error?) {
    queue.async {
      guard self.directURL?.lastPathComponent == fileURL.lastPathComponent, let id = self.takes.current else { return }
      self.detachAudio()
      var info = [String:String]()
      if error == nil || (error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool == true {
        info["file"] = self.directURL?.absoluteString
      } else {
        try? FileManager.default.removeItem(at:fileURL)
      }
      if let error { info["error"] = error.localizedDescription }
      #if DEBUG
      print("[record] native=\(self.mode) duration=\(output.recordedDuration.seconds) errors=\(error == nil ? 0 : 1)")
      #endif
      self.directFiles = nil
      self.completeRecording(id,info:info)
    }
  }
}
