import Foundation

// Native units throughout. A missing display conversion still permits native pinch.
struct ZoomLimits: Equatable {
  let minFactor: CGFloat
  let maxFactor: CGFloat
  let multiplier: CGFloat?
  let optical: [CGFloat]
  let duringRecording: Bool
  var adjustable: Bool { maxFactor > minFactor }

  init?(minimum: CGFloat, maximum: CGFloat, formatMaximum: CGFloat,
        display: CGFloat?, physical: Bool, videoActive: Bool) {
    guard minimum.isFinite, minimum >= 1, maximum.isFinite, formatMaximum.isFinite,
          min(maximum,formatMaximum) >= minimum else { return nil }
    minFactor = minimum
    maxFactor = min(maximum,formatMaximum)
    multiplier = display.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
    // Only the uncropped native base of a known single lens. A virtual
    // switch-over threshold is not evidence that a specific lens is in use.
    optical = physical && minimum == 1 ? [1] : []
    duringRecording = videoActive && maxFactor > minFactor
  }

  func target(_ requested: CGFloat, recording: Bool) -> CGFloat? {
    guard adjustable, requested.isFinite, !recording || duringRecording else { return nil }
    return min(maxFactor,max(minFactor,requested))
  }
}

// The recognizer supplies incremental scales. Multiplication retains every
// movement while a single session-queue drain is outstanding.
final class ZoomPinch {
  struct Sample {
    let generation: Int
    var scale: CGFloat
    var final: Bool
  }
  private let lock = NSLock()
  private var generation: Int?
  private var accepting = false
  private var pending: Sample?

  func reset(_ next: Int?) {
    lock.withLock {
      generation = next
      pending = nil
      accepting = false
    }
  }

  func offer(scale: CGFloat, began: Bool, final: Bool) -> Int? {
    lock.withLock {
      guard let generation else { return nil }
      if began { accepting = true }
      guard accepting else { return nil }
      accepting = !final
      let scheduled = pending != nil
      let factor = (pending?.scale ?? 1) * scale
      pending = Sample(generation:generation, scale:factor.isFinite && factor > 0 ? factor : pending?.scale ?? 1,
                       final:final)
      return scheduled ? nil : generation
    }
  }

  func take(_ token: Int) -> Sample? {
    lock.withLock {
      guard generation == token else { return nil }
      defer { pending = nil }
      return pending
    }
  }
}
