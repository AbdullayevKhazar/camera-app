import AVFoundation
import QuartzCore
import UIKit

extension FrameView {
  func transitionSession(_ state: SessionPolicy.State, error: String? = nil) {
    dispatchPrecondition(condition:.onQueue(queue))
    lifecycle.transition(state,now:CACurrentMediaTime())
    var info: [String:Any] = ["sessionState":state.rawValue,"cameraID":lifecycle.request.cameraID,
      "generation":generation.uuidString]
    if state == .running { info["mode"] = mode }
    if let error { info["sessionError"] = error }
    emitConfiguration(info)
  }

  // Stops always run, even when a newer foreground request is already queued.
  // Starts, delayed retries and ready events require the latest view revision.
  func applyRequest(_ request: SessionRequest, revision: Int) {
    dispatchPrecondition(condition:.onQueue(queue))
    let changedCamera = lifecycle.request.cameraID != request.cameraID
    lifecycle.update(request,revision:revision)
    if changedCamera {
      selectedFormat = nil
      manualValues.removeAll()
      savedZoom = nil
      mode = "SDR"
      modeBeforeSwitch = nil
      rebuild = true
    }
    if !request.enabled || changedCamera {
      stopSession(detached:!request.mounted)
    }
    if request.enabled && currentRequest { reconcileSession() }
  }

  private func endCapture(reason: String? = nil) {
    if let take = recording { stopMovie(take,reason:reason) }
    stopDirect()
    // An invalidated capture may never deliver its final delegate callback.
    // An already resolved photo keeps exporting on frame.photo.
    if photoRequest?.awaitingCapture == true {
      photoRequest = nil
      restoreOrientation()
      emit(["error":"Photo capture interrupted"])
    }
  }

  private func stopSession(detached: Bool) {
    transitionSession(.stopping)
    pauseDelivery(reconfiguring:detached || rebuild)
    endCapture()
    if session.isRunning || session.isInterrupted { session.stopRunning() }
    if detached && directURL == nil && !session.inputs.isEmpty { releaseGraph() }
    updateDirectPreview(false)
    transitionSession(.idle)
  }

  func resumeAfterCapture() {
    dispatchPrecondition(condition:.onQueue(queue))
    if !lifecycle.request.mounted {
      if device != nil && directURL == nil { releaseGraph() }
    } else if lifecycle.request.enabled && (lifecycle.state != .running || accessResetPending) {
      reconcileSession()
    }
  }

  private func releaseGraph() {
    pressureObserver = nil
    video.setSampleBufferDelegate(nil,queue:nil)
    session.beginConfiguration()
    session.outputs.forEach { session.removeOutput($0) }
    session.inputs.forEach { session.removeInput($0) }
    session.commitConfiguration()
    device = nil
    rebuild = true
  }

  private func configureGraph() throws {
    guard let d = AVCaptureDevice(uniqueID:lifecycle.request.cameraID), d.isConnected else {
      throw EngineError.unavailable
    }
    let input = try AVCaptureDeviceInput(device:d)
    pressureObserver = nil
    video.setSampleBufferDelegate(nil,queue:nil)
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    session.automaticallyConfiguresCaptureDeviceForWideColor = false
    session.outputs.forEach { session.removeOutput($0) }
    session.inputs.forEach { session.removeInput($0) }
    device = nil
    if session.canSetSessionPreset(.photo) { session.sessionPreset = .photo }
    guard session.canAddInput(input) else { throw EngineError.unavailable }
    session.addInput(input)
    if mode != "SDR" {
      try configureDirect(d)
    } else {
      for output in [video as AVCaptureOutput,photos] {
        guard session.canAddOutput(output) else { throw EngineError.unavailable }
        session.addOutput(output)
      }
      if let selectedFormat { try applyFormat(selectedFormat,to:d) }
      try d.lockForConfiguration()
      if d.activeFormat.supportedColorSpaces.contains(.sRGB) { d.activeColorSpace = .sRGB }
      if d.activeFormat.isVideoHDRSupported {
        d.automaticallyAdjustsVideoHDREnabled = false
        d.isVideoHDREnabled = false
      }
      d.unlockForConfiguration()
      video.alwaysDiscardsLateVideoFrames = true
      let format = kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
      if video.availableVideoPixelFormatTypes.contains(format) {
        video.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String:format]
      } else { video.videoSettings = [:] }
      video.setSampleBufferDelegate(self,queue:samples)
    }
    device = d
    orient(orientation)
    pressureObserver = d.observe(\.systemPressureState,options:[.new]) { [weak self] device, _ in
      guard let self else { return }
      self.queue.async { [weak self] in
        guard let self, self.device === device, self.currentRequest, self.lifecycle.request.enabled else { return }
        if device.systemPressureState.level == .shutdown { self.interruptSession() }
        else if self.lifecycle.state == .interrupted { self.reconcileSession() }
      }
    }
  }

  private var unavailable: Bool {
    session.isInterrupted || (device?.uniqueID == lifecycle.request.cameraID &&
      device?.isConnected == true && device?.systemPressureState.level == .shutdown)
  }

  func reconcileSession() {
    dispatchPrecondition(condition:.onQueue(queue))
    guard currentRequest, lifecycle.request.enabled else { return }
    if accessResetPending {
      guard !captureInProgress else { return }
      prepareFreeConfiguration()
    }
    let camera = AVCaptureDevice.authorizationStatus(for:.video)
    if microphone != nil && AVCaptureDevice.authorizationStatus(for:.audio) != .authorized {
      endCapture(reason:"Microphone access unavailable")
    }
    let configured = !rebuild && device?.isConnected == true && device?.uniqueID == lifecycle.request.cameraID
    let action = lifecycle.action(authorized:camera == .authorized, interrupted:unavailable,
      finishing:finishing || capturing, configured:configured, running:session.isRunning)
    switch action {
    case .wait: return
    case .deny: failSession("Camera access unavailable. Check Settings."); return
    case .interrupt: interruptSession(); return
    case .configure:
      guard grade.gpu != nil else { failSession("Metal unavailable"); return }
      transitionSession(.configuring)
      pauseDelivery()
      updateDirectPreview(false)
      do {
        try configureGraph()
        rebuild = false
        modeBeforeSwitch = nil
        announceConfiguration = true
      } catch {
        rebuild = true
        if let previous = modeBeforeSwitch {
          mode = previous
          modeBeforeSwitch = nil
          emit(["error":"This camera cannot record that codec."])
        }
        scheduleRecovery(error.localizedDescription)
        return
      }
    case .start, .resume: break
    }
    guard currentRequest, let device else { return }
    if unavailable { interruptSession(); return }
    if !session.isRunning {
      transitionSession(.starting)
      session.startRunning()
    }
    guard currentRequest else { return }
    if unavailable { interruptSession(); return }
    guard session.isRunning else { scheduleRecovery("Camera failed to start"); return }
    if accessResetPending {
      do {
        try applyControl("Auto",0,to:device)
        accessResetPending = false
      } catch {
        scheduleRecovery("Could not restore automatic camera controls")
        return
      }
    }
    restoreControls(device)
    transitionSession(.running)
    publishControls(device)
    startZoom(device)
    updateDirectPreview(mode != "SDR")
    publishFeed()
    if announceConfiguration {
      announceConfiguration = false
      if mode == "SDR" { capabilities(device) }
      else { emitConfiguration(["mode":mode]) }
    }
  }

  private func interruptSession() {
    guard lifecycle.request.enabled, lifecycle.state != .failed, lifecycle.state != .interrupted else { return }
    transitionSession(.interrupted)
    pauseDelivery(reconfiguring:false)
    updateDirectPreview(false)
    endCapture(reason:"Recording interrupted")
  }

  private func scheduleRecovery(_ message: String) {
    guard lifecycle.request.enabled, currentRequest, lifecycle.pending == nil, lifecycle.state != .failed else { return }
    if unavailable { interruptSession(); return }
    transitionSession(.recovering)
    pauseDelivery()
    updateDirectPreview(false)
    endCapture(reason:"Recording interrupted")
    guard let retry = lifecycle.retry() else { failSession(message); return }
    #if DEBUG
    print("[session] retry \(lifecycle.attempts) delay=\(retry.delay) reason=\(message)")
    #endif
    queue.asyncAfter(deadline:.now() + retry.delay) { [weak self] in
      guard let self, self.currentRequest, self.lifecycle.claim(retry.ticket) else { return }
      if self.lifecycle.attempts >= 2 { self.rebuild = true }
      self.reconcileSession()
    }
  }

  private func failSession(_ message: String) {
    stopSession(detached:false)
    transitionSession(.failed,error:"Camera unavailable. " + message)
  }

  @objc func sessionEvent(_ notification: Notification) {
    let revision = viewRevision
    let name = notification.name
    #if DEBUG
    let reason = notification.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber
    #endif
    let error = notification.userInfo?[AVCaptureSessionErrorKey] as? NSError
    let disconnected = notification.object as? AVCaptureDevice
    if name == AVAudioSession.interruptionNotification,
       notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt != AVAudioSession.InterruptionType.began.rawValue { return }
    queue.async { [weak self] in
      guard let self else { return }
      // A services reset invalidates the graph even if it arrived during a stop.
      if name == AVCaptureSession.runtimeErrorNotification,
         error?.code == AVError.Code.mediaServicesWereReset.rawValue { self.rebuild = true }
      guard self.lifecycle.revision == revision, self.currentRequest else { return }
      switch name {
      case AVCaptureSession.wasInterruptedNotification:
        #if DEBUG
        print("[session] interruption reason=\(reason?.intValue ?? -1)")
        #endif
        self.interruptSession()
      case AVCaptureSession.interruptionEndedNotification:
        if self.lifecycle.state == .interrupted { self.reconcileSession() }
      case AVCaptureSession.runtimeErrorNotification:
        #if DEBUG
        print("[session] runtime error=\(error?.code ?? 0) \(error?.localizedDescription ?? "")")
        #endif
        self.scheduleRecovery(error?.localizedDescription ?? "Capture session error")
      case AVCaptureDevice.wasDisconnectedNotification:
        guard let disconnected, disconnected === self.device else { return }
        self.rebuild = true
        self.scheduleRecovery("Camera disconnected")
      case AVAudioSession.interruptionNotification:
        if self.microphone != nil { self.endCapture(reason:"Audio interrupted") }
      default: break
      }
    }
  }

  private func updateDirectPreview(_ visible: Bool) {
    let revision = lifecycle.revision
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      if visible && self.viewRevision != revision { return }
      self.directPreview?.removeFromSuperlayer()
      self.directPreview = nil
      guard visible, self.window != nil, UIApplication.shared.applicationState == .active else { return }
      let layer = AVCaptureVideoPreviewLayer(session:self.session)
      layer.videoGravity = .resizeAspect
      layer.frame = self.bounds
      self.layer.addSublayer(layer)
      self.directPreview = layer
      self.setNeedsLayout()
    }
  }
}
