import ExpoModulesCore
import AVFoundation
import MetalKit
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
    // Increment for incompatible bridge signatures or payloads. These describe
    // the installed API. Hardware support is still negotiated per camera.
    Constant("apiVersion") { 3 }
    Constant("capabilities") {
      ["sessionState","lookRequests","recordingIDs","mediaRecovery",
       "zoomSnapshots","focusMetering","controlReadback","captureAccess"]
    }
    AsyncFunction("pendingMedia") { () throws -> [[String:String]] in
      try CaptureInbox.pending()
    }.runOnQueue(CaptureInbox.queue)
    AsyncFunction("saveMedia") { (uri: String) throws -> String? in
      try CaptureInbox.transfer(uri,discard:false)
    }.runOnQueue(CaptureInbox.queue)
    AsyncFunction("discardMedia") { (uri: String) throws in
      _ = try CaptureInbox.transfer(uri,discard:true)
    }.runOnQueue(CaptureInbox.queue)
    AsyncFunction("internalAccess") { () async -> Bool in
      await FrameModule.internalAccess()
    }
    View(FrameView.self) {
      Events("onStatus","onZoom")
      Prop("cameraID") { (view: FrameView, id: String) in view.configure(id) }
      Prop("running") { (view: FrameView, active: Bool) in view.run(active) }
      Prop("settings") { (view: FrameView, values: [String:Double]) in
        view.queue.async { view.noteInteraction(); view.applySettings(values) }
      }
      AsyncFunction("look") { (view: FrameView, name: String, id: String, promise: Promise) in
        view.selectLook(name, id:id, promise:promise)
      }
      AsyncFunction("zoom") { (view: FrameView, cameraID: String, generation: Int,
                             factor: Double, intent: String, promise: Promise) in
        view.queue.async {
          do {
            guard ["drag","preset","ramp"].contains(intent),
                  view.zoom.limits?.multiplier != nil else { throw EngineError.unavailable }
            try view.setZoom(cameraID:cameraID, generation:generation, factor:CGFloat(factor), intent:intent)
            promise.resolve(nil)
          } catch { promise.reject("ZOOM","Zoom unavailable for this camera configuration.") }
        }
      }
      AsyncFunction("adjust") { (view: FrameView, camera: String, generation: String, key: String, value: Double, promise: Promise) in
        view.queue.async {
          view.noteInteraction()
          view.adjust(camera,generation,key,value,promise)
        }
      }
      AsyncFunction("focusLock") { (view: FrameView, camera: String, generation: String,
                                  epoch: String, lock: Bool, promise: Promise) in
        view.queue.async {
          guard camera == view.device?.uniqueID, generation == view.generation.uuidString,
                epoch == view.previewEpoch?.uuidString,
                view.focusAction(lock ? .lock : .unlock,point:nil) else {
            promise.reject("FOCUS","Focus or metering unavailable"); return
          }
          promise.resolve(nil)
        }
      }
      AsyncFunction("mode") { (view:FrameView, mode:String) in view.queue.async { view.switchMode(mode) } }
      AsyncFunction("startRecording") { (view: FrameView, id: Int, mix: Double, promise: Promise) in
        view.queue.async {
          do { try view.startMovie(id:id,mix:mix); promise.resolve(nil) }
          catch {
            view.rejectRecording(id,command:"start",reason:error.localizedDescription)
            promise.reject("RECORD_START",error.localizedDescription)
          }
        }
      }
      AsyncFunction("stopRecording") { (view: FrameView, id: Int, promise: Promise) in
        view.queue.async {
          guard view.stopRecording(id:id) else {
            view.rejectRecording(id,command:"stop",reason:"Recording is no longer active.")
            promise.reject("RECORD_STOP","Recording is no longer active."); return
          }
          promise.resolve(nil)
        }
      }
      AsyncFunction("snap") { (view: FrameView, mix: Double) in view.snap(mix:mix) }
    }
  }
}

final class FrameView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
  let direct = AVCaptureMovieFileOutput()
  var directPreview:AVCaptureVideoPreviewLayer?
  var mode = "SDR"
  var modeBeforeSwitch: String?
  let audio = AVCaptureAudioDataOutput()
  var microphone: AVCaptureDeviceInput?
  // Session queue owns device state, shutter settings and take transitions.
  let queue = DispatchQueue(label:"frame.session", qos:.userInitiated)
  var directFiles: CaptureInbox?
  var directURL: URL? { directFiles?.main }
  var recordingTask = UIBackgroundTaskIdentifier.invalid // main
  var recording: Recording?
  var takes = RecordingIDs()
  var finishing = false
  var photoRequest: PhotoRequest?
  var capturing: Bool { photoRequest != nil }
  let photoQueue = DispatchQueue(label:"frame.photo", qos:.userInitiated, autoreleaseFrequency:.workItem)
  let onStatus = EventDispatcher()
  let onZoom = EventDispatcher()
  let zoom = ZoomState()

  // Both delegates share one FIFO. Only that queue reads or writes the delivery snapshot.
  let samples = DispatchQueue(label:"frame.samples", qos:.userInitiated)
  let media = DispatchQueue(label:"frame.media", qos:.userInitiated, autoreleaseFrequency:.workItem)
  private struct Feed {
    let grade: Grade
    let recording: Recording?
    let capturing: Bool
    let generation: UUID
    let preview: UUID?
    let canPreview60: Bool
  }
  private var feed: Feed? {
    didSet {
      #if DEBUG
      if feed?.preview != oldValue?.preview { diagnostics = PreviewDiagnostics() }
      #endif
    }
  }
  var deliveryPressure = RecordingPressure()
  private var recordingLimitUntil = 0.0
  private var pacing = PreviewPacing()
  private var interactionUntil = 0.0
  #if DEBUG
  private var diagnostics = PreviewDiagnostics()
  #endif
  private var nextThumbnail = 0.0
  private var lastSize = CGSize.zero
  var generation = UUID() // session
  let focusState = FocusState()
  var pendingControls = [String:PendingControl]()
  private var lastEpoch: UUID? // samples
  private struct PreviewState: Equatable {
    let layout: UUID
    let orientation: AVCaptureVideoOrientation
    let recording: Bool
  }
  private var previewLayout: UUID? // session
  private var publishedPreview: PreviewState? // session
  var previewEpoch: UUID? // session
  private var fastDisplay = false // session
  private var fastFormat = false // session
  private let videoSlots = DispatchSemaphore(value:2)
  private let audioSlots = DispatchSemaphore(value:16)

  func publishFeed() {
    dispatchPrecondition(condition:.onQueue(queue))
    let enabled = lifecycle.state == .running && currentRequest && mode == "SDR" && device != nil
    let preview = previewLayout.map {
      PreviewState(layout:$0, orientation:orientation, recording:recording != nil)
    }
    updatePreview(enabled ? preview : nil)
    let snapshot = enabled
      ? Feed(grade:recording?.grade ?? grade, recording:recording, capturing:capturing || finishing, generation:generation,
             preview:previewEpoch, canPreview60:fastFormat) : nil
    samples.async { self.feed = snapshot }
  }

  private func updatePreview(_ state: PreviewState?) {
    guard state != publishedPreview else { return }
    publishedPreview = state
    // Query capability only at a stream transition. The camera format and
    // recording frame durations remain entirely under the existing controls.
    fastFormat = false
    if state != nil, fastDisplay, let device {
      let duration = device.activeVideoMinFrameDuration.seconds
      fastFormat = duration > 0 && duration <= 1.0/59 &&
        device.activeFormat.videoSupportedFrameRateRanges.contains { $0.maxFrameRate >= 59.9 }
    }
    let epoch = state.map { _ in UUID() }
    previewEpoch = epoch
    focusState.target = nil
    focusState.imageSize = .zero
    renderer.reset(to:epoch)
    DispatchQueue.main.async { self.installPreview(epoch, layout:state?.layout) }
  }

  func pauseDelivery(reconfiguring: Bool = true) {
    dispatchPrecondition(condition:.onQueue(queue))
    invalidateFocus()
    cancelControls()
    invalidateZoom()
    generation = UUID()
    updatePreview(nil)
    // A permission sheet can briefly suspend the same session just before Record.
    if reconfiguring { frameSize = .zero }
    samples.async {
      self.feed = nil
      self.pacing = PreviewPacing()
      self.lastSize = .zero
    }
  }

  private let loader = DispatchQueue(label:"frame.looks", qos:.userInitiated)
  private var selection = UUID()
  var proUntil = 0.0
  var accessResetPending = false
  private let thumbnailSlot = DispatchSemaphore(value:1)
  private var lastInteraction = -Double.infinity // session

  func noteInteraction() {
    dispatchPrecondition(condition:.onQueue(queue))
    let now = CACurrentMediaTime()
    guard now - lastInteraction >= 0.15 else { return }
    lastInteraction = now
    samples.async { self.interactionUntil = now + 0.5 }
  }

  // Load bundled tables off the camera queue. A swipe may supersede a request.
  func selectLook(_ name:String, id:String, promise:Promise) {
    queue.async {
      self.noteInteraction()
      let token = UUID()
      self.selection = token
      if name.isEmpty && id.isEmpty {
        self.grade.look = nil
        promise.resolve("")
        return
      }
      guard self.recording == nil, !self.finishing, !name.isEmpty, Cube.validStem(id),
            CaptureAccess.free[id].map({ $0 == name }) ?? true,
            self.grade.appliedID != id else {
        promise.resolve(self.grade.appliedID)
        return
      }
      self.loader.async {
        guard self.queue.sync(execute: { self.selection == token }) else {
          promise.resolve(nil)
          return
        }
        let cube = try? Grade.load(name)
        self.queue.async {
          if self.selection == token, let cube, self.recording == nil, !self.finishing {
            self.grade.look = Grade.Look(id:id, cube:cube)
          }
          // A missing LUT leaves the last committed look intact, even if its
          // acknowledgement was superseded in JS. Report that identity.
          promise.resolve(self.grade.appliedID)
        }
      }
    }
  }
  let session = AVCaptureSession()
  let video = AVCaptureVideoDataOutput()
  let photos = AVCapturePhotoOutput()
  var grade: Grade { didSet { publishFeed() } }
  private let renderer: PreviewRenderer
  private let surface = UIView(frame:.zero)
  private let metal: MTLDevice?
  // UIKit and layer geometry are main-thread only.
  private var previewActive = UIApplication.shared.applicationState == .active
  private var previewLayer: CAMetalLayer?
  private var layoutID: UUID?
  private var drawableSize = CGSize.zero
  private var layoutOrientation: AVCaptureVideoOrientation = .portrait
  private var displaySupports60 = false
  var device: AVCaptureDevice?
  // Main publishes intent immediately, including while startRunning is in progress.
  private var requestedSession = SessionRequest()
  private let intentLock = NSLock()
  private var latestRevision = 0
  var lifecycle = SessionPolicy()
  var rebuild = true
  var announceConfiguration = false
  var manualValues = [String:Double]()
  var selectedFormat: String?
  var savedZoom: CGFloat?
  var pressureObserver: NSKeyValueObservation?
  var viewRevision: Int { intentLock.withLock { latestRevision } }
  var currentRequest: Bool { lifecycle.revision == viewRevision }
  var canCapture: Bool { lifecycle.state == .running && currentRequest && session.isRunning && !session.isInterrupted }
  required init(appContext: AppContext? = nil) {
    let device = MTLCreateSystemDefaultDevice()
    let initial = Grade(device:device)
    metal = device
    grade = initial
    renderer = PreviewRenderer(grade:initial)
    super.init(appContext:appContext)
    addSubview(surface)
    let pinchGesture = UIPinchGestureRecognizer(target:self,action:#selector(pinch(_:)))
    let tapGesture = FocusTap(target:self,action:#selector(tap(_:)))
    let hold = FocusHold(target:self,action:#selector(holdFocus(_:)))
    hold.minimumPressDuration = 0.5
    hold.allowableMovement = 10
    tapGesture.require(toFail:hold)
    tapGesture.require(toFail:pinchGesture)
    surface.addGestureRecognizer(pinchGesture)
    surface.addGestureRecognizer(hold)
    surface.addGestureRecognizer(tapGesture)
    let center = NotificationCenter.default
    for name in [AVCaptureSession.wasInterruptedNotification, AVCaptureSession.interruptionEndedNotification,
                 AVCaptureSession.runtimeErrorNotification] {
      center.addObserver(self, selector:#selector(sessionEvent(_:)), name:name, object:session)
    }
    center.addObserver(self, selector:#selector(sessionEvent(_:)), name:AVCaptureDevice.wasDisconnectedNotification, object:nil)
    center.addObserver(self, selector:#selector(sessionEvent(_:)), name:AVAudioSession.interruptionNotification, object:nil)
    for name in [UIApplication.didEnterBackgroundNotification, UIApplication.willResignActiveNotification,
                 UIApplication.didBecomeActiveNotification] {
      center.addObserver(self, selector:#selector(previewActivityChanged(_:)), name:name, object:nil)
    }
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    pressureObserver?.invalidate()
  }

  // Never resize a drawable pool in use by the render thread. Only replace the
  // layer at a transition, leaving the view, gestures and GPU resources intact.
  private func installPreview(_ epoch: UUID?, layout: UUID?) {
    dispatchPrecondition(condition:.onQueue(.main))
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }
    previewLayer?.removeFromSuperlayer()
    previewLayer = nil
    displayedEpoch = nil
    // A hold begun on a previous lens or layout must not land on the new one.
    for gesture in surface.gestureRecognizers ?? [] where gesture is FocusHold || gesture is FocusTap {
      gesture.isEnabled = false
      gesture.isEnabled = true
    }
    guard previewActive, let epoch, let layout, layout == layoutID, let metal, window != nil else { return }
    let target = CAMetalLayer()
    target.device = metal
    target.framebufferOnly = false
    target.pixelFormat = .bgra8Unorm
    target.colorspace = Grade.space
    target.frame = surface.bounds
    target.drawableSize = drawableSize
    surface.layer.addSublayer(target)
    previewLayer = target
    displayedEpoch = epoch
    renderer.attach(target, for:epoch)
  }

  private func suspendPreview() {
    guard layoutID != nil else { return }
    layoutID = nil
    renderer.reset(to:nil)
    installPreview(nil, layout:nil)
    queue.async {
      self.previewLayout = nil
      self.publishFeed()
    }
  }

  @objc private func previewActivityChanged(_ notification: Notification) {
    previewActive = notification.name == UIApplication.didBecomeActiveNotification
    updateRequest { $0.foreground = previewActive }
    if previewActive { setNeedsLayout() }
    else { suspendPreview() }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    surface.frame = bounds
    let orientation = window?.windowScene?.interfaceOrientation
    let o: AVCaptureVideoOrientation = orientation == .landscapeLeft ? .landscapeLeft :
      orientation == .landscapeRight ? .landscapeRight : .portrait
    directPreview?.frame = bounds
    directPreview?.connection?.videoOrientation = o
    guard previewActive, window != nil, !bounds.isEmpty else {
      suspendPreview()
      return
    }
    let scale = min(2,traitCollection.displayScale)
    let size = CGSize(width:max(1,bounds.width*scale),height:max(1,bounds.height*scale))
    let highRate = (window?.screen.maximumFramesPerSecond ?? 0) >= 60
    guard layoutID == nil || drawableSize != size || layoutOrientation != o || displaySupports60 != highRate else { return }
    let id = UUID()
    let viewSize = surface.bounds.size
    layoutID = id
    drawableSize = size
    layoutOrientation = o
    displaySupports60 = highRate
    renderer.reset(to:nil)
    installPreview(nil, layout:nil)
    queue.async {
      self.previewLayout = id
      self.focusState.viewSize = viewSize
      self.fastDisplay = highRate
      self.orient(o)
      self.publishFeed()
    }
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    previewActive = UIApplication.shared.applicationState == .active
    updateRequest {
      $0.mounted = window != nil
      $0.foreground = previewActive
    }
    if window == nil {
      suspendPreview()
    } else { setNeedsLayout() }
  }
  var deferredOrientation: AVCaptureVideoOrientation?
  var orientation: AVCaptureVideoOrientation = .portrait
  func orient(_ o: AVCaptureVideoOrientation) {
    if recording != nil || photoRequest?.awaitingCapture == true { deferredOrientation = o; return }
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
  func restoreOrientation() {
    if let value = deferredOrientation {
      deferredOrientation = nil
      orient(value)
      publishFeed()
    }
  }
  func emit(_ info:[String:Any]) { DispatchQueue.main.async { self.onStatus(info) } }
  // Configuration events belong to a lens. Completed media must still be
  // delivered even when the originating camera is no longer selected.
  func emitConfiguration(_ info: [String:Any]) {
    let id = lifecycle.request.cameraID
    let revision = lifecycle.revision
    DispatchQueue.main.async { [weak self] in
      guard let self, self.viewRevision == revision, self.requestedSession.mounted,
            self.requestedSession.cameraID == id else { return }
      self.onStatus(info)
    }
  }
  func run(_ enabled: Bool) { updateRequest { $0.requested = enabled } }
  func configure(_ id: String) { updateRequest { $0.cameraID = id } }

  private func updateRequest(_ change: (inout SessionRequest) -> Void) {
    dispatchPrecondition(condition:.onQueue(.main))
    var next = requestedSession
    change(&next)
    guard next != requestedSession else { return }
    requestedSession = next
    let revision = intentLock.withLock {
      latestRevision += 1
      return latestRevision
    }
    queue.async { [request = next] in self.applyRequest(request,revision:revision) }
  }

  var frameSize = CGSize.zero
  private var displayedEpoch: UUID? // main
  @objc func tap(_ g:UITapGestureRecognizer) {
    if g.state == .ended { sendFocus(.tap,g) }
  }
  @objc func holdFocus(_ g:FocusHold) {
    if g.state == .began && g.numberOfTouches == 1 { sendFocus(.lock,g) }
  }
  private func sendFocus(_ action: FocusAction, _ gesture: UIGestureRecognizer) {
    guard let epoch = displayedEpoch, previewActive else { return }
    let point = gesture.location(in:surface)
    queue.async {
      guard self.previewEpoch == epoch else { return }
      _ = self.focusAction(action,point:point)
    }
  }
  func reducePreview(for take: Recording) {
    dispatchPrecondition(condition:.onQueue(samples))
    if feed?.recording === take { recordingLimitUntil = CACurrentMediaTime() + 1.5 }
  }

  private func rejected(_ take: Recording, video: Bool) {
    switch deliveryPressure.reject(video:video,now:CACurrentMediaTime()) {
    case .reducePreview: reducePreview(for:take)
    case .stop: queue.async { self.stopMovie(take,reason:"Recording stopped due to sustained capture overload") }
    case .none: break
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    dispatchPrecondition(condition:.onQueue(samples))
    guard let feed else { return }
    if output === audio {
      guard let take = feed.recording else { return }
      guard audioSlots.wait(timeout:.now()) == .success else { rejected(take,video:false); return }
      media.async { [audioSlots] in
        defer { audioSlots.signal() }
        take.appendAudio(sample)
      }
      return
    }
    guard output === video, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
    let pts = sample.presentationTimeStamp
    let process = ProcessInfo.processInfo
    let thermal = process.thermalState
    let lowPower = process.isLowPowerModeEnabled
    let now = CACurrentMediaTime()
    let limited = feed.recording != nil && now < recordingLimitUntil
    let hot = thermal == .serious || thermal == .critical || limited
    let show = feed.preview != nil && pacing.select(time:pts.seconds, canRun60:feed.canPreview60,
      nominal:thermal == .nominal && !lowPower, hot:hot, readLoad:{ [renderer] in renderer.takeLoad() })
    #if DEBUG
    diagnostics.capture(skipped:feed.preview != nil && !show, target:pacing.fps, thermal:thermal, renderer:renderer)
    #endif
    guard feed.recording != nil || show else { return }
    guard videoSlots.wait(timeout:.now()) == .success else {
      #if DEBUG
      diagnostics.rejected += 1
      #endif
      if let take = feed.recording { rejected(take,video:true) }
      return
    }
    let quality = CGFloat(pacing.scale)
    let size = CGSize(width:CGFloat(CVPixelBufferGetWidth(buffer)),height:CGFloat(CVPixelBufferGetHeight(buffer)))
    if size != lastSize || lastEpoch != feed.preview {
      lastSize = size
      lastEpoch = feed.preview
      queue.async { [generation = feed.generation, epoch = feed.preview] in
        guard self.generation == generation, self.previewEpoch == epoch else { return }
        self.frameSize = size
        self.focusState.imageSize = size
        self.publishFocus()
      }
    }
    let duration = sample.duration
    let thumbnail = show && now >= nextThumbnail && feed.recording == nil && !feed.capturing &&
      !hot && !pacing.underPressure && thumbnailSlot.wait(timeout:.now()) == .success
    if thumbnail {
      nextThumbnail = now + (lowPower || thermal == .fair ? 1.0 : now < interactionUntil ? 0.5 : 0.2)
    }
    // Strongly retain the pixel buffer through the asynchronous handoff. CIImage
    // keeps its source alive for the existing bounded preview and thumbnail paths.
    media.async { [self, buffer] in
      defer { videoSlots.signal() }
      var grade = feed.grade
      if show && feed.recording != nil { grade.shareGrainPhase() }
      let input = CIImage(cvPixelBuffer:buffer)
      let rendered = feed.recording?.appendVideo(input,grade:grade,time:pts,duration:duration,preview:show && !limited)
      if show, let epoch = feed.preview {
        renderer.offer(PreviewFrame(source:rendered ?? input, grade:rendered == nil ? grade : nil, quality:quality, epoch:epoch))
        if thumbnail {
          DispatchQueue.main.async { [thumbnailSlot, renderer, context = grade.context] in
            Thumbnail.update(input, context:context, renderer:renderer, epoch:epoch) {
              thumbnailSlot.signal()
            }
          }
        }
      }
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didDrop sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard output === video else { return }
    if let take = feed?.recording { rejected(take,video:true) }
    #if DEBUG
    diagnostics.dropped += 1
    #endif
  }
}
