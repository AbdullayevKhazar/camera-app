import AVFoundation
import ExpoModulesCore
import UIKit

// Owned by frame.session except for the locked gesture mailbox.
final class ZoomState {
  let pinch = ZoomPinch()
  var generation = 0
  var sequence = 0
  var limits: ZoomLimits?
  var format: AVCaptureDevice.Format?
  var observers: [NSKeyValueObservation] = []
  var changes: DispatchSourceUserDataAdd?
  var pinching = false
  var ramping = false
  var lastFactor: CGFloat?
  var sampleScheduled = false
}

extension FrameView {
  private func zoomLimits(_ d: AVCaptureDevice) -> ZoomLimits? {
    let display: CGFloat?
    if #available(iOS 18.0, *) { display = d.displayVideoZoomFactorMultiplier }
    else { display = nil }
    let connection = video.connection(with:.video)
    let physical = !d.isVirtualDevice && [AVCaptureDevice.DeviceType.builtInWideAngleCamera,
      .builtInTelephotoCamera, .builtInUltraWideCamera].contains(d.deviceType)
    return ZoomLimits(minimum:d.minAvailableVideoZoomFactor, maximum:d.maxAvailableVideoZoomFactor,
      formatMaximum:d.activeFormat.videoMaxZoomFactor, display:display, physical:physical,
      videoActive:mode == "SDR" && connection?.isActive == true && connection?.isEnabled == true)
  }

  func invalidateZoom() {
    dispatchPrecondition(condition:.onQueue(queue))
    zoom.observers.removeAll()
    zoom.changes?.cancel()
    zoom.changes = nil
    zoom.pinch.reset(nil)
    if let d = device, zoom.ramping, (try? d.lockForConfiguration()) != nil {
      defer { d.unlockForConfiguration() }
      if d.isRampingVideoZoom { d.cancelVideoZoomRamp() }
      if d.uniqueID == lifecycle.request.cameraID { savedZoom = d.videoZoomFactor }
    }
    zoom.pinching = false
    zoom.ramping = false
    zoom.sampleScheduled = false
    zoom.lastFactor = nil
    zoom.limits = nil
    zoom.format = nil
    zoom.generation += 1
    publishZoom(origin:"reset", final:true)
  }

  func startZoom(_ d: AVCaptureDevice) {
    dispatchPrecondition(condition:.onQueue(queue))
    guard mode == "SDR", canCapture else { return }
    if zoom.changes != nil { invalidateZoom() }
    zoom.generation += 1
    let token = zoom.generation
    let changes = DispatchSource.makeUserDataAddSource(queue:queue)
    zoom.changes = changes
    // KVO may arrive on arbitrary threads, including under the device lock.
    // Merge notifications and read the device only on the session queue.
    changes.setEventHandler { [weak self, weak d] in
      guard let self, let d, self.zoom.generation == token, self.device === d,
            self.canCapture, self.mode == "SDR" else { return }
      self.zoomChanged(d)
    }
    changes.resume()
    func observe<Value>(_ key: KeyPath<AVCaptureDevice, Value>) {
      zoom.observers.append(d.observe(key,options:[.new]) { _,_ in changes.add(data:1) })
    }
    observe(\.minAvailableVideoZoomFactor)
    observe(\.maxAvailableVideoZoomFactor)
    observe(\.activeFormat)
    observe(\.videoZoomFactor)
    observe(\.isRampingVideoZoom)
    if #available(iOS 18.0, *) { observe(\.displayVideoZoomFactorMultiplier) }
    if let connection = video.connection(with:.video) {
      zoom.observers.append(connection.observe(\.isActive) { _,_ in changes.add(data:1) })
      zoom.observers.append(connection.observe(\.isEnabled) { _,_ in changes.add(data:1) })
    }
    zoom.format = d.activeFormat
    zoom.limits = zoomLimits(d)
    zoom.pinch.reset(zoom.limits?.adjustable == true ? zoom.generation : nil)
    publishZoom(origin:"reset", final:true)
  }

  // AVFoundation can coalesce intermediate factor notifications. Maintain
  // one outstanding sample while a ramp is active. KVO can finish it sooner.
  private func sampleRamp() {
    guard zoom.ramping, !zoom.sampleScheduled else { return }
    zoom.sampleScheduled = true
    let token = zoom.generation
    queue.asyncAfter(deadline:.now() + 1.0/30) { [weak self] in
      guard let self, self.zoom.generation == token else { return }
      self.zoom.sampleScheduled = false
      guard self.zoom.ramping, self.canCapture, let d = self.device else { return }
      self.zoomChanged(d, sample:true)
      self.sampleRamp()
    }
  }

  private func zoomChanged(_ d: AVCaptureDevice, sample: Bool = false) {
    if zoom.format != d.activeFormat || zoom.limits != zoomLimits(d) { startZoom(d); return }
    if zoom.ramping {
      let final = !d.isRampingVideoZoom
      guard final || (sample && zoom.lastFactor != d.videoZoomFactor) else { return }
      zoom.ramping = !final
      publishZoom(origin:"preset", final:final)
    } else if !zoom.pinching && zoom.lastFactor != d.videoZoomFactor {
      publishZoom(origin:"reset", final:true)
    }
  }

  private func publishZoom(origin: String, final: Bool) {
    let revision = lifecycle.revision
    zoom.sequence += 1
    var info: [String:Any] = ["version":1, "cameraID":lifecycle.request.cameraID,
      "generation":zoom.generation, "sequence":zoom.sequence, "origin":origin, "final":final]
    if let d = device, let limits = zoom.limits {
      let applied = d.videoZoomFactor
      zoom.lastFactor = applied
      if applied.isFinite {
        savedZoom = applied
        info["factor"] = applied
        info["min"] = limits.minFactor
        info["max"] = limits.maxFactor
        info["multiplier"] = limits.multiplier
        info["optical"] = limits.optical
        info["ramp"] = limits.adjustable
        info["duringRecording"] = limits.duringRecording
      }
    }
    DispatchQueue.main.async { [weak self, info] in
      guard let self, self.viewRevision == revision else { return }
      self.onZoom(info)
    }
  }

  // No graph changes. The same command path owns presets, drags and pinch.
  func setZoom(cameraID: String, generation: Int, factor: CGFloat, intent: String,
               final: Bool = true) throws {
    dispatchPrecondition(condition:.onQueue(queue))
    guard canCapture, mode == "SDR", !finishing, !capturing,
          let d = device, d.isConnected, d.uniqueID == cameraID,
          generation == zoom.generation, let limits = zoom.limits,
          !zoom.pinching || intent == "pinch" else { throw EngineError.unavailable }
    do {
      try d.lockForConfiguration()
      defer { d.unlockForConfiguration() }
      guard zoom.format == d.activeFormat, let live = zoomLimits(d), live == limits,
            let target = live.target(intent == "pinch" ? d.videoZoomFactor * factor : factor,
                                     recording:recording != nil) else { throw EngineError.unavailable }
      if d.isRampingVideoZoom { d.cancelVideoZoomRamp() }
      zoom.pinching = intent == "pinch" && !final
      zoom.ramping = intent == "ramp" && abs(d.videoZoomFactor - target) > 0.00001
      if zoom.ramping {
        d.ramp(toVideoZoomFactor:target, withRate:6)
      } else {
        d.videoZoomFactor = target
      }
    } catch {
      zoom.pinching = false
      zoomChanged(d)
      throw error
    }
    noteInteraction()
    publishZoom(origin:intent == "ramp" ? "preset" : intent, final:final && !zoom.ramping)
    sampleRamp()
  }

  @objc func pinch(_ gesture: UIPinchGestureRecognizer) {
    let began = gesture.state == .began
    let final = gesture.state == .ended || gesture.state == .cancelled || gesture.state == .failed
    let scale = gesture.scale
    gesture.scale = 1
    guard let token = zoom.pinch.offer(scale:scale,began:began,final:final) else { return }
    queue.asyncAfter(deadline:.now() + (began || final ? 0 : 0.032)) { [weak self] in
      guard let self, let sample = self.zoom.pinch.take(token) else { return }
      do {
        try self.setZoom(cameraID:self.lifecycle.request.cameraID, generation:sample.generation,
                         factor:sample.scale, intent:"pinch", final:sample.final)
      } catch {
        self.zoom.pinching = false
        if self.zoom.generation == token { self.publishZoom(origin:"reset", final:true) }
      }
    }
  }
}
