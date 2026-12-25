import ExpoModulesCore
import AVFoundation
import MetalKit
import ImageIO
private final class MetalSurface: UIView {
  override class var layerClass: AnyClass { CAMetalLayer.self }
  var metal: CAMetalLayer { layer as! CAMetalLayer }
}
import StoreKit
import UIKit

public class FrameModule: Module {
  private static func internalAccess() async -> Bool {
    #if FRAME_INTERNAL_PRO
    if #available(iOS 16.0, *) {
      do {
        guard case .verified(let transaction) = try await AppTransaction.shared else { return false }
        return transaction.environment == .sandbox &&
          transaction.bundleID == "com.xezerabdullayev.framecamera"
      } catch { return false }
    }
    #endif
    return false
  }

  public func definition() -> ModuleDefinition {
    Name("FrameEngine")
    AsyncFunction("internalAccess") { () async -> Bool in
      await FrameModule.internalAccess()
    }
    View(FrameView.self) {
      Events("onStatus")
      Prop("cameraID") { (view: FrameView, id: String) in view.configure(id) }
      Prop("running") { (view: FrameView, active: Bool) in view.run(active) }
      Prop("settings") { (view: FrameView, values: [String:Double]) in
        view.queue.async { view.grade.options = values }
      }
      AsyncFunction("look") { (view: FrameView, name: String, promise: Promise) in
        view.queue.async {
          do { try view.grade.select(name); promise.resolve(nil) }
          catch { promise.reject("LUT","Use a valid RGB .cube with a unit domain.") }
        }
      }
      AsyncFunction("adjust") { (view: FrameView, key: String, value: Double, promise: Promise) in
        view.queue.async {
          do { try view.adjust(key,value); promise.resolve(nil) }
          catch { promise.reject("CONTROL","Control unavailable") }
        }
      }
      AsyncFunction("mode") { (view:FrameView, mode:String) in view.queue.async { view.switchMode(mode) } }
      AsyncFunction("record") { (view: FrameView) in view.queue.async { view.toggleMovie() } }
      AsyncFunction("snap") { (view: FrameView) in view.snap() }
    }
  }
}

final class FrameView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate {
  let direct = AVCaptureMovieFileOutput()
  var directPreview:AVCaptureVideoPreviewLayer?
  var mode = "SDR"
  let audio = AVCaptureAudioDataOutput()
  var microphone: AVCaptureDeviceInput?
  var movie: Movie?
  var clean: Movie?
  var lastPreview = CMTime.invalid
  var nextThumbnail = 0.0
  let onStatus = EventDispatcher()
  let queue = DispatchQueue(label:"frame.engine", qos:.userInitiated)
  let session = AVCaptureSession()
  let video = AVCaptureVideoDataOutput()
  let photos = AVCapturePhotoOutput()
  let grade: Grade
  private let surface: MetalSurface
  var device: AVCaptureDevice?
  var active = false
  var capturing = false
  var settingsAtCapture = [String:Double]()
  var cubeAtCapture: Cube?
  let slots = DispatchSemaphore(value: 2)

  required init(appContext: AppContext? = nil) {
    let metal = MTLCreateSystemDefaultDevice()
    grade = Grade(device:metal)
    surface = MetalSurface(frame:.zero)
    super.init(appContext:appContext)
    surface.metal.device = metal
    surface.metal.framebufferOnly = false
    surface.metal.pixelFormat = .bgra8Unorm
    surface.metal.colorspace = Grade.space
    addSubview(surface)
    surface.addGestureRecognizer(UIPinchGestureRecognizer(target:self,action:#selector(pinch(_:))))
    surface.addGestureRecognizer(UITapGestureRecognizer(target:self,action:#selector(tap(_:))))
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    surface.frame = bounds
    let scale = min(2,traitCollection.displayScale)
    surface.metal.drawableSize = CGSize(width:max(1,bounds.width*scale),height:max(1,bounds.height*scale))
    let orientation = window?.windowScene?.interfaceOrientation
    let o: AVCaptureVideoOrientation = orientation == .landscapeLeft ? .landscapeLeft :
      orientation == .landscapeRight ? .landscapeRight : .portrait
    directPreview?.frame = bounds
    directPreview?.connection?.videoOrientation = o
    queue.async { self.orient(o) }
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { run(false) }
  }
  var deferredOrientation: AVCaptureVideoOrientation?
  var orientation: AVCaptureVideoOrientation = .portrait
  func orient(_ o: AVCaptureVideoOrientation) {
    if movie != nil { deferredOrientation = o; return }
    orientation = o
    for output in [video as AVCaptureOutput,photos] {
      if let c = output.connection(with:.video) {
        if c.isVideoOrientationSupported { c.videoOrientation = o }
        if c.isVideoMirroringSupported {
          c.automaticallyAdjustsVideoMirroring = false
          c.isVideoMirrored = device?.position == .front
        }
      }
    }
  }
  func emit(_ info:[String:Any]) { DispatchQueue.main.async { self.onStatus(info) } }
  func run(_ enabled:Bool) {
    queue.async {
      self.active = enabled
      if !enabled && self.direct.isRecording { self.direct.stopRecording() }
      if !enabled && self.movie != nil { self.toggleMovie() }
      if enabled && self.device != nil { self.session.startRunning() }
      else { self.session.stopRunning() }
    }
  }
  func configure(_ id:String) {
    queue.async {
      guard self.grade.gpu != nil else { self.emit(["error":"Metal unavailable"]); return }
      guard AVCaptureDevice.authorizationStatus(for:.video) == .authorized,
            let d = AVCaptureDevice(uniqueID:id), let input = try? AVCaptureDeviceInput(device:d) else {
        self.emit(["error":"Camera unavailable"]); return
      }
      self.mode = "SDR"
      DispatchQueue.main.async { self.directPreview?.removeFromSuperlayer(); self.directPreview = nil }
      self.session.beginConfiguration()
      self.session.automaticallyConfiguresCaptureDeviceForWideColor = false
      self.session.inputs.forEach { self.session.removeInput($0) }
      self.session.outputs.forEach { self.session.removeOutput($0) }
      if self.session.canSetSessionPreset(.photo) { self.session.sessionPreset = .photo }
      self.device = nil
      defer {
        self.session.commitConfiguration()
        if self.active && self.device != nil { self.session.startRunning() }
      }
      guard self.session.canAddInput(input) else { self.emit(["error":"Camera unavailable"]); return }
      self.session.addInput(input)
      for output in [self.video as AVCaptureOutput,self.photos] {
        guard self.session.canAddOutput(output) else { self.emit(["error":"Output unavailable"]); return }
        self.session.addOutput(output)
      }
      if (try? d.lockForConfiguration()) != nil {
        if d.activeFormat.supportedColorSpaces.contains(.sRGB) { d.activeColorSpace = .sRGB }
        if d.activeFormat.isVideoHDRSupported { d.automaticallyAdjustsVideoHDREnabled = false; d.isVideoHDREnabled = false }
        d.unlockForConfiguration()
      }
      self.device = d
      self.video.alwaysDiscardsLateVideoFrames = true
      let format = kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
      if self.video.availableVideoPixelFormatTypes.contains(format) {
        self.video.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String:format]
      } else { self.video.videoSettings = [:] }
      self.video.setSampleBufferDelegate(self,queue:self.queue)
      self.orient(self.orientation)
      self.capabilities(d)
    }
  }
  @objc func pinch(_ g:UIPinchGestureRecognizer) {
    let scale = g.scale
    g.scale = 1
    queue.async {
      guard let d = self.device, (try? d.lockForConfiguration()) != nil else { return }
      d.videoZoomFactor = min(d.maxAvailableVideoZoomFactor,max(d.minAvailableVideoZoomFactor,d.videoZoomFactor*scale))
      d.unlockForConfiguration()
    }
  }
  var frameSize = CGSize.zero
  @objc func tap(_ g:UITapGestureRecognizer) {
    let p = g.location(in:surface), bounds = surface.bounds
    queue.async {
      guard let d = self.device, d.isFocusPointOfInterestSupported, d.isFocusModeSupported(.autoFocus),
        self.frameSize.width > 0 else { return }
      let r = AVMakeRect(aspectRatio:self.frameSize,insideRect:bounds)
      guard r.contains(p), (try? d.lockForConfiguration()) != nil else { return }
      let u = (p.x-r.minX)/r.width, y = (p.y-r.minY)/r.height
      let x = d.position == .front ? 1-u : u
      switch self.orientation {
      case .landscapeRight: d.focusPointOfInterest = CGPoint(x:x,y:y)
      case .landscapeLeft: d.focusPointOfInterest = CGPoint(x:1-x,y:1-y)
      default: d.focusPointOfInterest = CGPoint(x:y,y:1-x)
      }
      d.focusMode = .autoFocus
      d.unlockForConfiguration()
    }
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    if output === audio {
      func send(_ m:Movie?) {
        if let m, let start = m.first, sample.presentationTimeStamp >= start, m.audio.isReadyForMoreMediaData { m.audio.append(sample) }
      }
      send(movie)
      send(clean)
      return
    }
    guard active, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
    let pts = sample.presentationTimeStamp
    let interval = ProcessInfo.processInfo.thermalState.rawValue >= 2 ? 1.0/15 : 1.0/30
    let show = !lastPreview.isValid || pts < lastPreview || (pts-lastPreview).seconds >= interval-0.001
    guard movie != nil || show else { return }
    let input = CIImage(cvPixelBuffer:buffer)
    let now = CACurrentMediaTime()
    if now >= nextThumbnail && movie == nil && !capturing &&
       ProcessInfo.processInfo.thermalState == .nominal && !ProcessInfo.processInfo.isLowPowerModeEnabled {
      nextThumbnail = now + 0.5
      DispatchQueue.main.async { [grade] in Thumbnail.update(input,context:grade.context) }
    }
    let image = grade.apply(input)
    frameSize = image.extent.size
    do {
      try movie?.append(image,pts,grade.context)
      try clean?.append(input,pts,grade.context)
    } catch { toggleMovie() }
    guard show else { return }
    lastPreview = pts
    guard slots.wait(timeout:.now()) == .success else { return }
    DispatchQueue.main.async { [self] in
      guard let drawable = surface.metal.nextDrawable(), let command = grade.gpu?.makeCommandBuffer() else {
        slots.signal(); return
      }
      let rect = CGRect(origin:.zero,size:surface.metal.drawableSize)
      let target = AVMakeRect(aspectRatio:image.extent.size,insideRect:rect)
      let scale = target.width/image.extent.width
      let fitted = image.transformed(by:CGAffineTransform(translationX:target.minX,y:target.minY).scaledBy(x:scale,y:scale))
      grade.context.render(fitted.composited(over:CIImage(color:.black)), to:drawable.texture,
        commandBuffer:command,bounds:rect,colorSpace:Grade.space)
      command.present(drawable)
      command.addCompletedHandler { [slots] _ in slots.signal() }
      command.commit()

    }
  }
  func snap() {
    queue.async {
      guard self.session.isRunning, !self.capturing else { self.emit(["error":"Camera busy"]); return }
      self.capturing = true
      self.settingsAtCapture = self.grade.options
      self.cubeAtCapture = self.grade.cube
      let s = AVCapturePhotoSettings()
      if self.grade.options["flash"] == 1 && self.photos.supportedFlashModes.contains(.on) { s.flashMode = .on }
      self.photos.capturePhoto(with:s,delegate:self)
    }
  }
  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    queue.async {
      defer { self.capturing = false }
      guard error == nil, let data = photo.fileDataRepresentation(),
        let source = CIImage(data:data,options:[.applyOrientationProperty:true]) else {
        self.emit(["error":"Photo failed"]); return
      }
      let previous = self.grade.options, oldCube = self.grade.cube
      self.grade.options = self.settingsAtCapture
      self.grade.cube = self.cubeAtCapture
      let result = self.grade.apply(source)
      self.grade.options = previous
      self.grade.cube = oldCube
      let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".jpg")
      do {
        try self.grade.context.writeJPEGRepresentation(of:result,to:url,colorSpace:Grade.space,
          options:[CIImageRepresentationOption(rawValue:kCGImageDestinationLossyCompressionQuality as String):0.97])
        var info = ["file":url.absoluteString]
        if self.settingsAtCapture["keep"] == 1 {
          let original = url.deletingPathExtension().appendingPathExtension("original.jpg")
          try data.write(to:original,options:.atomic)
          info["original"] = original.absoluteString
        }
        self.emit(info)
      } catch { self.emit(["error":"Export failed"]) }
    }
  }
}
