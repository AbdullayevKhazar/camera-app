import AVFoundation
import CoreImage
import Foundation
import Metal
import QuartzCore

struct PreviewFrame {
  let source: CIImage
  let grade: Grade? // nil for an already graded SDR writer surface
  let quality: CGFloat
  let epoch: UUID
}

final class PreviewRenderer {
  private let render = DispatchQueue(label:"frame.render", qos:.userInitiated, autoreleaseFrequency:.workItem)
  private let context: CIContext
  private let gpu: MTLCommandQueue?
  private let black = CIImage(color:.black)

  // Protect the mailbox only. Never hold this lock across drawable acquisition,
  // Core Image, command submission or a call into UIKit.
  private let lock = NSLock()
  private var epoch: UUID?
  private var layer: CAMetalLayer?
  private var pending: PreviewFrame?
  private var scheduled = false
  private var inFlight = 0
  private var load = PreviewLoad()
  #if DEBUG
  private var counters = RenderCounters()

  func takeCounters() -> RenderCounters? {
    guard lock.try() else { return nil }
    defer { counters = RenderCounters(); lock.unlock() }
    return counters
  }
  #endif

  init(grade: Grade) {
    context = grade.context
    gpu = grade.gpu
  }

  // Reject late offers and delayed main-thread attachment, including when a
  // sequence of transitions returns to the same size and camera settings.
  func reset(to epoch: UUID?) {
    lock.withLock {
      self.epoch = epoch
      layer = nil
      pending = nil
      load = PreviewLoad()
      #if DEBUG
      counters = RenderCounters()
      #endif
    }
  }

  // The main thread finishes configuring the layer before publishing it.
  func attach(_ target: CAMetalLayer, for epoch: UUID) {
    dispatchPrecondition(condition:.onQueue(.main))
    lock.withLock {
      guard self.epoch == epoch else { return }
      layer = target
      scheduleLocked()
    }
  }

  // Polled once per source-time window. A busy lock defers the decision to
  // another sample. Capture delivery never waits for the renderer.
  func takeLoad() -> PreviewLoad? {
    guard lock.try() else { return nil }
    defer { load = PreviewLoad(); lock.unlock() }
    return load
  }

  func allowsThumbnail(_ epoch: UUID) -> Bool {
    lock.withLock { self.epoch == epoch && layer != nil && inFlight < 2 }
  }

  func offer(_ frame: PreviewFrame) {
    lock.withLock {
      guard epoch == frame.epoch else { return }
      // Outstanding work on arrival means the previous frame exceeded its budget.
      load.offers += 1
      if pending != nil || scheduled || inFlight > 0 { load.busy += 1 }
      #if DEBUG
      if pending != nil { counters.replaced += 1 }
      #endif
      pending = frame
      scheduleLocked()
    }
  }

  private func scheduleLocked() {
    guard layer != nil, pending != nil, !scheduled, inFlight < 2 else { return }
    scheduled = true
    render.async { self.draw() }
  }

  private func draw() {
    dispatchPrecondition(condition:.onQueue(render))
    defer {
      lock.withLock {
        scheduled = false
        scheduleLocked()
      }
    }
    guard let target = lock.withLock({ pending == nil ? nil : layer }) else { return }
    guard let drawable = target.nextDrawable() else {
      // No retry loop. Wait for a fresh frame unless a new surface already took over.
      lock.withLock { if layer === target { pending = nil } }
      return
    }
    // nextDrawable can stall. Take the latest image only after it returns.
    let latest: PreviewFrame? = lock.withLock {
      guard layer === target else { return nil }
      defer { pending = nil }
      return pending
    }
    guard let frame = latest, let command = gpu?.makeCommandBuffer() else { return }
    let image = frame.source
    let texture = drawable.texture
    let rect = CGRect(x:0, y:0, width:CGFloat(texture.width), height:CGFloat(texture.height))
    let fit = AVMakeRect(aspectRatio:image.extent.size,insideRect:rect)
    // Grade only the newest frame, at the fitted content size (excluding bars).
    // Do not upscale a small source before spatial processing.
    let ratio = min(1, fit.width / image.extent.width * frame.quality)
    let down = CGAffineTransform(scaleX:ratio,y:ratio)
    let base = ratio < 1
      ? image.clampedToExtent().transformed(by:down,highQualityDownsample:true)
          .cropped(to:image.extent.applying(down))
      : image
    let graded = frame.grade?.apply(base, previewScale:ratio) ?? base
    // Keep reduced effects at their intended size even if CI fuses transforms.
    let output = frame.quality < 1 && ratio < 1 && frame.grade?.hasProcessing == true
      ? graded.insertingIntermediate(cache:false) : graded
    let scale = fit.width / output.extent.width
    let fitted = output.transformed(by:CGAffineTransform(translationX:fit.minX,y:fit.minY).scaledBy(x:scale,y:scale))
    context.render(fitted.composited(over:black), to:texture,
      commandBuffer:command,bounds:rect,colorSpace:Grade.space)

    // A retired layer is detached, so even previously committed frames cannot
    // overwrite its replacement. Count outstanding commands across transitions.
    let current = lock.withLock {
      guard layer === target else { return false }
      inFlight += 1
      #if DEBUG
      counters.size = base.extent.size
      #endif
      return true
    }
    guard current else { return }
    #if DEBUG
    let submittedEpoch = frame.epoch
    drawable.addPresentedHandler { [weak self] shown in
      guard let self, shown.presentedTime > 0 else { return }
      self.lock.withLock {
        if self.epoch == submittedEpoch { self.counters.presented += 1 }
      }
    }
    #endif
    command.present(drawable)
    command.addCompletedHandler { [self, image] completed in
      // Hold the lazy image graph (including its source pixel buffer) until GPU completion.
      withExtendedLifetime(image) {}
      lock.withLock {
        #if DEBUG
        if epoch == submittedEpoch && completed.gpuStartTime > 0 && completed.gpuEndTime > completed.gpuStartTime {
          counters.gpuSeconds += completed.gpuEndTime - completed.gpuStartTime
          counters.timed += 1
        }
        #endif
        inFlight -= 1
        scheduleLocked()
      }
    }
    command.commit()
  }
}
