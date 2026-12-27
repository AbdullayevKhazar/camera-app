#if DEBUG
import Foundation
import QuartzCore

// Protected by PreviewRenderer's existing lock. Presentation callbacks count
// only drawables with a nonzero on-screen time, never command submissions.
struct RenderCounters {
  var presented = 0
  var timed = 0
  var gpuSeconds = 0.0
  var replaced = 0
  var size = CGSize.zero
}

// Owned by frame.samples. Formatting and output happen once per window off capture.
struct PreviewDiagnostics {
  private var start: Double?
  private var delivered = 0
  private var skipped = 0
  var rejected = 0
  var dropped = 0

  mutating func capture(skipped: Bool, target: Int, thermal: ProcessInfo.ThermalState,
                        renderer: PreviewRenderer) {
    let now = CACurrentMediaTime()
    delivered += 1
    if skipped { self.skipped += 1 }
    guard let start else { self.start = now; return }
    let duration = now - start
    guard duration >= 3, let metrics = renderer.takeCounters() else { return }
    let window = self
    self = PreviewDiagnostics()
    self.start = now
    DispatchQueue.global(qos:.utility).async {
      let capture = String(format:"%.1f", Double(window.delivered) / duration)
      let shown = String(format:"%.1f", Double(metrics.presented) / duration)
      let gpu = metrics.timed == 0 ? "n/a" :
        String(format:"%.2f ms", 1000 * metrics.gpuSeconds / Double(metrics.timed))
      let size = "\(Int(metrics.size.width.rounded()))x\(Int(metrics.size.height.rounded()))"
      print("[preview] capture \(capture) fps, target \(target), presented \(shown) fps, " +
            "scheduled skips \(window.skipped), replaced \(metrics.replaced), " +
            "AV drops \(window.dropped), media rejects \(window.rejected), " +
            "GPU \(gpu), thermal \(thermal.rawValue), processing \(size)")
    }
  }
}
#endif
