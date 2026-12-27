import AVFoundation
import CoreImage
import QuartzCore
import UIKit

struct RecordingError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

private final class Movie {
  static let space = CGColorSpace(name:CGColorSpace.itur_709) ?? Grade.space
  // Bound the writer pool even when an encoder or preview retains older surfaces.
  private static let limits = [kCVPixelBufferPoolAllocationThresholdKey as String:8] as CFDictionary
  private let writer: AVAssetWriter
  private let pixels: AVAssetWriterInputPixelBufferAdaptor
  private let audio: AVAssetWriterInput
  private var end: CMTime?
  #if DEBUG
  private(set) var allocationFailures = 0
  #endif
  let bounds: CGRect

  init(size: CGSize, url: URL) throws {
    guard size.width > 0, size.height > 0 else { throw EngineError.failed }
    bounds = CGRect(origin:.zero,size:size)
    let videoSettings: [String:Any] = [
      AVVideoCodecKey:AVVideoCodecType.hevc,AVVideoWidthKey:Int(size.width),AVVideoHeightKey:Int(size.height),
      AVVideoColorPropertiesKey:[AVVideoColorPrimariesKey:AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey:AVVideoTransferFunction_ITU_R_709_2,AVVideoYCbCrMatrixKey:AVVideoYCbCrMatrix_ITU_R_709_2]]
    let audioSettings: [String:Any] = [AVFormatIDKey:kAudioFormatMPEG4AAC,
      AVNumberOfChannelsKey:1,AVSampleRateKey:48000,AVEncoderBitRateKey:128000]
    let writer = try AVAssetWriter(outputURL:url,fileType:.mov)
    guard writer.canApply(outputSettings:videoSettings,forMediaType:.video),
          writer.canApply(outputSettings:audioSettings,forMediaType:.audio) else {
      try? FileManager.default.removeItem(at:url)
      throw RecordingError("Unsupported HEVC or AAC settings")
    }
    let video = AVAssetWriterInput(mediaType:.video,outputSettings:videoSettings)
    self.writer = writer
    pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:video,sourcePixelBufferAttributes:[
      kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String:Int(size.width),kCVPixelBufferHeightKey as String:Int(size.height),
      kCVPixelBufferMetalCompatibilityKey as String:true])
    audio = AVAssetWriterInput(mediaType:.audio,outputSettings:audioSettings)
    video.expectsMediaDataInRealTime = true
    audio.expectsMediaDataInRealTime = true
    do {
      guard writer.canAdd(video) else { throw RecordingError("Unsupported HEVC format") }
      writer.add(video)
      guard writer.canAdd(audio) else { throw RecordingError("Unsupported AAC input") }
      writer.add(audio)
      guard writer.startWriting() else { throw failure }
    } catch {
      discard()
      throw error
    }
  }

  private var failure: Error { writer.error ?? RecordingError("Encoder rejected media") }

  func ready(video: Bool) throws -> Bool {
    guard writer.status == .writing else { throw failure }
    return (video ? pixels.assetWriterInput : audio).isReadyForMoreMediaData
  }

  func begin(_ time: CMTime) {
    writer.startSession(atSourceTime:time)
  }

  func surface() throws -> CVPixelBuffer? {
    guard let pool = pixels.pixelBufferPool else { throw failure }
    var buffer: CVPixelBuffer?
    let status = CVPixelBufferPoolCreatePixelBufferWithAuxAttributes(nil,pool,Self.limits,&buffer)
    #if DEBUG
    if status != kCVReturnSuccess || buffer == nil { allocationFailures += 1 }
    #endif
    if status == kCVReturnWouldExceedAllocationThreshold { return nil }
    guard status == kCVReturnSuccess, let buffer else {
      throw RecordingError("Video buffer allocation failed (\(status))")
    }
    return buffer
  }

  func append(_ buffer: CVPixelBuffer, time: CMTime, duration: CMTime) throws {
    guard pixels.append(buffer,withPresentationTime:time) else { throw failure }
    end = time + duration
  }

  func appendAudio(_ sample: CMSampleBuffer) throws {
    guard audio.append(sample) else { throw failure }
  }

  func discard() {
    guard writer.status != .completed else { return }
    if writer.status == .writing { writer.cancelWriting() }
    try? FileManager.default.removeItem(at:writer.outputURL)
  }

  func finish(on media: DispatchQueue, completion: @escaping (Result<String,Error>) -> Void) {
    guard writer.status == .writing, let end else {
      let error = writer.error ?? RecordingError("No video frames recorded")
      discard()
      completion(.failure(error))
      return
    }
    writer.endSession(atSourceTime:end)
    pixels.assetWriterInput.markAsFinished()
    audio.markAsFinished()
    writer.finishWriting {
      media.async {
        if self.writer.status == .completed {
          completion(.success(self.writer.outputURL.absoluteString))
        } else {
          let error = self.failure
          self.discard()
          completion(.failure(error))
        }
      }
    }
  }
}

// Only frame.media touches this state. Both encoders use the same source clock,
// video admission decision and bounded audio FIFO, including during startup.
final class Recording {
  // The tools are locked for the take. Both preview and encoder use this copy.
  let grade: Grade
  private var movie: Movie?
  private var clean: Movie?
  private var failure: String?
  private var first: CMTime?
  private var end: CMTime?
  private var videoTiming = TrackTiming()
  private var audioTiming = TrackTiming()
  private var pending = [CMSampleBuffer]()
  private var audioBlocked = false
  private var wroteAudio = false
  private var pressure = RecordingPressure()
  private let fallbackDuration: CMTime
  private let signal: (Recording, RecordingPressure.Action) -> Void
  #if DEBUG
  private var frames = 0
  private var writerErrors = 0
  private var stalls = 0
  private var rejectedVideo = 0
  private var rejectedAudio = 0
  #endif

  init(grade: Grade, duration: CMTime, signal: @escaping (Recording, RecordingPressure.Action) -> Void) {
    self.grade = grade
    fallbackDuration = duration.isNumeric && duration > .zero ? duration : CMTime(value:1,timescale:30)
    self.signal = signal
  }

  private var files: CaptureInbox?

  func start(size: CGSize, keep: Bool) -> Bool {
    do {
      let outputs = try CaptureInbox(video:true)
      files = outputs
      movie = try Movie(size:size,url:outputs.main)
      if keep { clean = try Movie(size:size,url:outputs.original) }
      return true
    } catch {
      movie?.discard()
      movie = nil
      files = nil
      #if DEBUG
      print("[record] start failed dual=\(keep) errors=1 \(error.localizedDescription)")
      #endif
      fail((keep ? "Cannot start dual recording" : "Cannot start recording") + " at \(Int(size.width))×\(Int(size.height)). " + error.localizedDescription)
      return false
    }
  }

  private func fail(_ message: String) {
    guard failure == nil else { return }
    failure = message
    signal(self,.stop)
  }

  private func busy(video: Bool) {
    let action = pressure.reject(video:video,now:CACurrentMediaTime())
    if action == .stop { fail("Recording stopped due to sustained encoder overload") }
    else if action == .reducePreview { signal(self,action) }
  }

  private func ready(video: Bool) throws -> Bool {
    guard let movie else { return false }
    let mainReady = try movie.ready(video:video)
    let cleanReady = try clean?.ready(video:video) ?? true
    #if DEBUG
    if !mainReady || !cleanReady { stalls += 1 }
    #endif
    return mainReady && cleanReady
  }

  func appendAudio(_ sample: CMSampleBuffer) {
    guard failure == nil else { return }
    switch audioTiming.observe(sample.presentationTimeStamp.seconds,duration:sample.duration.seconds) {
    case .discontinuity: fail("Audio timestamp discontinuity"); return
    case .reject:
      #if DEBUG
      rejectedAudio += 1
      #endif
      return
    case .accept: break
    }
    if pending.count == 16 { drainAudio() }
    if pending.count == 16 {
      pending.removeFirst()
      busy(video:false)
    }
    pending.append(sample)
    drainAudio()
  }

  private func drainAudio() {
    guard failure == nil, let movie, let first, let end else { return }
    do {
      while let sample = pending.first {
        let time = sample.presentationTimeStamp
        guard time < end else { return }
        // The session start trims a straddling packet. Never shift later audio.
        if time < first && (!sample.duration.isNumeric || time + sample.duration <= first) {
          pending.removeFirst()
          continue
        }
        guard try ready(video:false) else {
          if !audioBlocked { signal(self,.reducePreview) }
          audioBlocked = true
          return
        }
        audioBlocked = false
        pending.removeFirst()
        try movie.appendAudio(sample)
        try clean?.appendAudio(sample)
        wroteAudio = true
      }
    } catch {
      #if DEBUG
      writerErrors += 1
      rejectedAudio += 1
      #endif
      fail("Audio recording failed. " + error.localizedDescription)
    }
  }

  // Return a read-only preview only for a fully rendered SDR frame. CIImage
  // retains the Rec.709 surface through the renderer's Metal completion.
  func appendVideo(_ input: CIImage, grade: Grade, time: CMTime, duration: CMTime, preview: Bool) -> CIImage? {
    guard failure == nil, let movie else { return nil }
    let step = duration.isNumeric && duration > .zero ? duration : fallbackDuration
    switch videoTiming.observe(time.seconds,duration:step.seconds) {
    case .discontinuity: fail("Video timestamp discontinuity"); return nil
    case .reject:
      #if DEBUG
      rejectedVideo += 1
      #endif
      return nil
    case .accept: break
    }
    guard input.extent == movie.bounds else {
      fail("Recording dimensions changed unexpectedly")
      return nil
    }
    if wroteAudio && audioTiming.stalled(at:time.seconds) {
      fail("Audio capture interrupted")
      return nil
    }
    do {
      guard try ready(video:true) else { busy(video:true); return nil }
      if first == nil {
        movie.begin(time)
        clean?.begin(time)
        first = time
      }
      let processed = grade.hasProcessing
      guard let buffer = try movie.surface() else { busy(video:true); return nil }
      // Both adaptors have identical dimensions, BGRA layout and Rec.709 tags.
      // They may read the same immutable surface only when grading is a no-op.
      var original = buffer
      if let clean, processed {
        guard let separate = try clean.surface() else { busy(video:true); return nil }
        original = separate
        grade.context.render(input,to:original,bounds:movie.bounds,colorSpace:Movie.space)
      }
      grade.context.render(grade.apply(input),to:buffer,bounds:movie.bounds,colorSpace:Movie.space)
      try movie.append(buffer,time:time,duration:step)
      try clean?.append(original,time:time,duration:step)
      end = time + step
      #if DEBUG
      frames += 1
      #endif
      drainAudio()
      return preview && processed ? CIImage(cvPixelBuffer:buffer,options:[.colorSpace:Movie.space]) : nil
    } catch {
      #if DEBUG
      writerErrors += 1
      rejectedVideo += 1
      #endif
      fail((clean == nil ? "Video recording failed. " : "Dual recording failed. ") + error.localizedDescription)
      return nil
    }
  }

  func finish(on media: DispatchQueue, delivery: RecordingPressure, reason: String?,
              retries: Int = 10, completion: @escaping ([String:String]) -> Void) {
    drainAudio()
    if let end, let sample = pending.first, sample.presentationTimeStamp < end {
      if failure == nil && retries > 0 {
        media.asyncAfter(deadline:.now() + .milliseconds(10)) {
          self.finish(on:media,delivery:delivery,reason:reason,retries:retries-1,completion:completion)
        }
        return
      }
      if failure == nil { failure = "Audio encoder stalled while finishing" }
      #if DEBUG
      rejectedAudio += pending.filter { $0.presentationTimeStamp < end }.count
      #endif
    }
    pending.removeAll()
    guard let movie else {
      completion(["error":failure ?? "Recording unavailable"])
      return
    }
    // Finish each URL independently. A failed encoder must never delete a good sibling.
    movie.finish(on:media) { result in
      if let clean = self.clean {
        clean.finish(on:media) { original in
          completion(self.report(result,original,delivery,reason))
        }
      } else {
        completion(self.report(result,nil,delivery,reason))
      }
    }
  }

  private func report(_ main: Result<String,Error>, _ original: Result<String,Error>?,
                      _ delivery: RecordingPressure, _ reason: String?) -> [String:String] {
    files = nil
    var info = [String:String]()
    var warnings = [String]()
    if let failure { warnings.append(failure) }
    if let reason { warnings.append(reason) }
    do { info["file"] = try main.get() }
    catch { warnings.append("Video export failed. " + error.localizedDescription) }
    if let original {
      do {
        let path = try original.get()
        info[info["file"] == nil ? "file" : "original"] = path
      } catch { warnings.append("Original export failed. " + error.localizedDescription) }
    }
    if info["file"] != nil && !wroteAudio { warnings.append("No audio was recorded.") }
    if !warnings.isEmpty { info["error"] = warnings.joined(separator:" ") }
    #if DEBUG
    let seconds = max(0,(end?.seconds ?? 0) - (first?.seconds ?? 0))
    let fps = seconds > 0 ? Double(frames) / seconds : 0
    let errors = writerErrors + (info["file"] == nil ? 1 : 0) + (original != nil && info["original"] == nil ? 1 : 0)
    let videoDrops = rejectedVideo + pressure.video + delivery.video
    let audioDrops = rejectedAudio + pressure.audio + delivery.audio
    let allocationFailures = (movie?.allocationFailures ?? 0) + (clean?.allocationFailures ?? 0)
    print("[record] fps=\(fps) duration=\(seconds) videoDrops=\(videoDrops) audioDrops=\(audioDrops) " +
          "readinessStalls=\(stalls) gaps=\(videoTiming.gaps + audioTiming.gaps) poolFailures=\(allocationFailures) errors=\(errors)")
    #endif
    return info
  }
}

extension FrameView {
  func startMovie(id: Int, mix: Double) throws {
    dispatchPrecondition(condition:.onQueue(queue))
    guard takes.begin(id) else { throw RecordingError("Stale or duplicate recording") }
    do {
      guard canCapture, captureAuthorized, !finishing, !capturing, directURL == nil, recording == nil else {
        throw RecordingError("Recording unavailable")
      }
      if mode != "SDR" { try startDirect(); return }
      guard frameSize.width > 0,
        AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
        let mic = AVCaptureDevice.default(for:.audio) else { throw EngineError.unavailable }
      let input = try AVCaptureDeviceInput(device:mic)
      guard session.canAddInput(input) else { throw EngineError.failed }
      session.addInput(input)
      microphone = input
      guard session.canAddOutput(audio) else { throw EngineError.failed }
      session.addOutput(audio)
      audio.setSampleBufferDelegate(self,queue:samples)
      let take = Recording(grade:grade.forCapture(mix:mix), duration:device?.activeVideoMinFrameDuration ?? .invalid) { [weak self] take, action in
        guard let self else { return }
        if action == .stop { self.queue.async { self.stopMovie(take) } }
        else { self.samples.async { self.reducePreview(for:take) } }
      }
      recording = take
      protectRecording()
      let keep = grade.options["keep"] == 1
      // Enqueue writer setup before publishing this take to either delegate.
      media.async { [frameSize] in
        guard take.start(size:frameSize,keep:keep) else { return }
        self.queue.async {
          if self.recording === take { self.emit(["recordingID":id,"recording":true]) }
        }
      }
      publishFeed()
    } catch {
      takes.end(id)
      detachAudio()
      throw error as? RecordingError ?? RecordingError("Cannot record this format with audio")
    }
  }

  func stopRecording(id: Int) -> Bool {
    dispatchPrecondition(condition:.onQueue(queue))
    guard takes.current == id, !finishing else { return false }
    if let take = recording { stopMovie(take) }
    else if directURL != nil { stopDirect() }
    else { return false }
    return true
  }

  // Reject the command, never the existing take. An automatic stop can race
  // with a user stop while a valid file is still being finalized.
  func rejectRecording(_ id: Int, command: String, reason: String) {
    dispatchPrecondition(condition:.onQueue(queue))
    emit(["recordingID":id,"rejected":command,"reason":reason,
          "activeTake":takes.current == id,"finishing":takes.current == id && finishing])
  }

  func completeRecording(_ id: Int, info: [String:String]) {
    dispatchPrecondition(condition:.onQueue(queue))
    guard takes.end(id) else { return }
    finishing = false
    publishFeed()
    var result: [String:Any] = info
    result["recordingID"] = id
    result["recording"] = false
    emit(result)
    releaseRecording()
    resumeAfterCapture()
  }

  func stopMovie(_ take: Recording, reason: String? = nil) {
    dispatchPrecondition(condition:.onQueue(queue))
    guard recording === take, let id = takes.current else { return }
    recording = nil
    finishing = true
    emit(["recordingID":id,"finishing":true])
    publishFeed()
    // The delivery FIFO seals the take. Its last admitted append is ahead of finish.
    samples.async {
      let delivery = self.deliveryPressure
      self.deliveryPressure = RecordingPressure()
      self.media.async {
        take.finish(on:self.media,delivery:delivery,reason:reason) { info in
          self.queue.async {
            self.completeRecording(id,info:info)
          }
        }
      }
    }
    detachAudio()
    restoreOrientation()
  }

  func detachAudio() {
    if let mic = microphone {
      if session.outputs.contains(audio) { session.removeOutput(audio) }
      audio.setSampleBufferDelegate(nil,queue:nil)
      if session.inputs.contains(mic) { session.removeInput(mic) }
      microphone = nil
    }
  }

  // Request time before background entry. All task IDs are main-thread owned.
  func protectRecording() {
    DispatchQueue.main.async {
      self.recordingTask = UIApplication.shared.beginBackgroundTask(withName:"Finish recording") { [weak self] in
        self?.endRecordingTask()
      }
    }
  }

  func releaseRecording() {
    DispatchQueue.main.async { self.endRecordingTask() }
  }

  private func endRecordingTask() {
    guard recordingTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(recordingTask)
    recordingTask = .invalid
  }
}
