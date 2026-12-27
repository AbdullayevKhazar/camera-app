import AVFoundation
import CoreImage
import ImageIO

// The session owns the request until the single export completes. Only the
// shutter-time values and the resolved photo cross over to the photo worker.
struct PhotoRequest {
  let id: Int64
  let grade: Grade
  let orientation: AVCaptureVideoOrientation
  let mirrored: Bool
  var photo: AVCapturePhoto?
  var awaitingCapture = true
}

extension FrameView: AVCapturePhotoCaptureDelegate {
  func snap(mix: Double) {
    queue.async {
      guard self.canCapture, self.captureAuthorized, self.mode == "SDR",
            self.recording == nil, !self.finishing, !self.capturing,
            let connection = self.photos.connection(with:.video) else {
        self.emit(["error":"Camera busy"]); return
      }
      let settings = AVCapturePhotoSettings()
      let request = PhotoRequest(id:settings.uniqueID, grade:self.grade.forCapture(mix:mix), orientation:self.orientation,
                                 mirrored:connection.isVideoMirroringSupported && connection.isVideoMirrored)
      self.photoRequest = request
      self.publishFeed()
      // AVFoundation embeds rotation and mirroring in the capture. Defer layout
      // changes while the request is outstanding and apply the metadata once.
      if connection.isVideoOrientationSupported { connection.videoOrientation = request.orientation }
      if connection.isVideoMirroringSupported && connection.isVideoMirrored != request.mirrored {
        connection.isVideoMirrored = request.mirrored
      }
      if request.grade.options["flash"] == 1 && self.photos.supportedFlashModes.contains(.on) {
        settings.flashMode = .on
      }
      self.photos.capturePhoto(with:settings,delegate:self)
    }
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    queue.async {
      guard self.photoRequest?.id == photo.resolvedSettings.uniqueID,
            self.photoRequest?.awaitingCapture == true, error == nil else { return }
      self.photoRequest?.photo = photo
    }
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishCaptureFor settings: AVCaptureResolvedPhotoSettings, error: Error?) {
    queue.async {
      guard let request = self.photoRequest, request.id == settings.uniqueID, request.awaitingCapture else { return }
      self.photoRequest?.awaitingCapture = false
      self.restoreOrientation()
      guard error == nil, let photo = request.photo else {
        self.completePhoto(request.id, info:["error":"Photo failed"])
        return
      }
      self.photoRequest?.photo = nil
      self.photoQueue.async { [id = request.id, grade = request.grade] in
        let info = exportPhoto(photo, grade:grade)
        self.queue.async { self.completePhoto(id, info:info) }
      }
    }
  }

  private func completePhoto(_ id: Int64, info: [String:String]) {
    dispatchPrecondition(condition:.onQueue(queue))
    guard let request = photoRequest, request.id == id else { return }
    photoRequest = nil
    publishFeed()
    resumeAfterCapture()
    // A temporary window detach must not strand the pending shutter. If JS
    // has gone away, the next camera mount can still recover the files.
    emit(info)
  }
}

private func exportPhoto(_ photo: AVCapturePhoto, grade: Grade) -> [String:String] {
  guard let data = photo.fileDataRepresentation(), let files = try? CaptureInbox(video:false) else {
    return ["error":"Photo failed"]
  }
  defer { files.close() }
  var info = [String:String]()
  do {
    guard let source = CIImage(data:data,options:[.applyOrientationProperty:true]) else { throw EngineError.failed }
    let result = grade.apply(source)
    try grade.context.writeJPEGRepresentation(of:result,to:files.main,colorSpace:Grade.space,
      options:[CIImageRepresentationOption(rawValue:kCGImageDestinationLossyCompressionQuality as String):0.97])
    info["file"] = files.main.absoluteString
  } catch {
    try? FileManager.default.removeItem(at:files.main)
    info["error"] = "Graded photo export failed"
  }
  if grade.options["keep"] == 1 {
    do {
      try data.write(to:files.original,options:.atomic)
      info[info["file"] == nil ? "file" : "original"] = files.original.absoluteString
    } catch {
      info["error"] = info["file"] == nil ? "Photo export failed" : "Original photo export failed"
    }
  }
  return info
}
