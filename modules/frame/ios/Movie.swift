import AVFoundation
import CoreImage

final class Movie {
  let writer: AVAssetWriter
  let pixels: AVAssetWriterInputPixelBufferAdaptor
  let audio: AVAssetWriterInput
  let bounds: CGRect
  var first: CMTime?
  var wrote = false
  init(size:CGSize) throws {
    guard size.width > 0 else { throw EngineError.failed }
    bounds = CGRect(origin:.zero,size:size)
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".mov")
    writer = try AVAssetWriter(outputURL:url,fileType:.mov)
    let video = AVAssetWriterInput(mediaType:.video,outputSettings:[
      AVVideoCodecKey:AVVideoCodecType.hevc,AVVideoWidthKey:Int(size.width),AVVideoHeightKey:Int(size.height),
      AVVideoColorPropertiesKey:[AVVideoColorPrimariesKey:AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey:AVVideoTransferFunction_ITU_R_709_2,AVVideoYCbCrMatrixKey:AVVideoYCbCrMatrix_ITU_R_709_2]])
    pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:video,sourcePixelBufferAttributes:[
      kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String:Int(size.width),kCVPixelBufferHeightKey as String:Int(size.height),
      kCVPixelBufferMetalCompatibilityKey as String:true])
    audio = AVAssetWriterInput(mediaType:.audio,outputSettings:[AVFormatIDKey:kAudioFormatMPEG4AAC,
      AVNumberOfChannelsKey:1,AVSampleRateKey:48000,AVEncoderBitRateKey:128000])
    video.expectsMediaDataInRealTime = true
    audio.expectsMediaDataInRealTime = true
    guard writer.canAdd(video),writer.canAdd(audio) else { throw EngineError.failed }
    writer.add(video)
    writer.add(audio)
    guard writer.startWriting() else { throw EngineError.failed }
  }
  func append(_ image:CIImage,_ time:CMTime,_ context:CIContext) throws {
    guard writer.status == .writing else { throw EngineError.failed }
    if first == nil { writer.startSession(atSourceTime:time); first = time }
    guard pixels.assetWriterInput.isReadyForMoreMediaData else { return }
    var buffer:CVPixelBuffer?
    guard let pool = pixels.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil,pool,&buffer) == 0,
          let buffer else { throw EngineError.failed }
    context.render(image,to:buffer,bounds:bounds,colorSpace:CGColorSpace(name:CGColorSpace.itur_709) ?? Grade.space)
    guard pixels.append(buffer,withPresentationTime:time) else { throw EngineError.failed }
    wrote = true
  }
}
extension FrameView {
  func toggleMovie() {
    if mode != "SDR" { toggleDirect(); return }
    if let current = movie {
      movie = nil
      if let o = deferredOrientation { orient(o); deferredOrientation = nil }
      let other = clean
      clean = nil
      detachAudio()
      let writer = current.writer
      guard current.wrote,writer.status == .writing else {
        writer.cancelWriting(); emit(["error":"Video export failed"]); return
      }
      current.pixels.assetWriterInput.markAsFinished()
      current.audio.markAsFinished()
      writer.finishWriting {
        guard writer.status == .completed else { self.emit(["error":"Video export failed"]); return }
        let path = writer.outputURL.absoluteString
        guard let other else { self.emit(["file":path]); return }
        guard other.wrote, other.writer.status == .writing else {
          self.emit(["file":path,"error":"Original unavailable"]); return
        }
        other.pixels.assetWriterInput.markAsFinished()
        other.audio.markAsFinished()
        other.writer.finishWriting {
          if other.writer.status == .completed { self.emit(["file":path,"original":other.writer.outputURL.absoluteString]) }
          else { self.emit(["file":path,"error":"Original unavailable"]) }
        }
      }
      return
    }
    do {
      guard active, AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
        let mic = AVCaptureDevice.default(for:.audio) else { throw EngineError.unavailable }
      let input = try AVCaptureDeviceInput(device:mic)
      guard session.canAddInput(input) else { throw EngineError.failed }
      session.addInput(input)
      microphone = input
      guard session.canAddOutput(audio) else { throw EngineError.failed }
      session.addOutput(audio)
      audio.setSampleBufferDelegate(self,queue:queue)
      let main = try Movie(size:frameSize)
      if grade.options["keep"] == 1 { clean = try Movie(size:frameSize) }
      movie = main
      emit(["recording":true])
    } catch { detachAudio(); emit(["error":"Cannot record this format with audio"]) }
  }
  func detachAudio() {
    if let mic = microphone {
      if session.outputs.contains(audio) { session.removeOutput(audio) }
      session.removeInput(mic)
      microphone = nil
    }
  }
}
