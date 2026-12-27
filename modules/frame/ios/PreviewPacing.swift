// Pure policy owned by frame.samples. All times are source presentation seconds.
// A busy offer means the previous render was still outstanding at the next deadline.
struct PreviewLoad {
  var offers = 0
  var busy = 0
  var overloaded: Bool { offers >= 4 && busy * 4 >= offers }
  var clear: Bool { offers >= 4 && busy * 12 < offers }
}

struct PreviewPacing {
  private(set) var fps = 30
  private var reduction = 0
  private var slowWindows = 0
  private var goodWindows = 0
  private var lowSourceWindows = 0
  private var windowStart: Double?
  private var intervals = 0
  private var previous: Double?
  private var deadline: Double?
  private var coolAfter = -Double.infinity

  var scale: Double { reduction == 0 ? 1 : reduction == 1 ? 0.85 : 0.70 }
  var underPressure: Bool { reduction > 0 || slowWindows > 0 || fps == 15 }

  mutating func select(time: Double, canRun60: Bool, nominal: Bool, hot: Bool,
                       readLoad: () -> PreviewLoad?) -> Bool {
    guard time.isFinite else { return false }
    if let previous {
      if time == previous { return false }
      if time < previous || time - previous > 1 {
        self = PreviewPacing()
        _ = readLoad()
      }
    }
    previous = time
    let oldRate = fps
    if hot { coolAfter = time + 3 }
    let ceiling = time < coolAfter ? 15 : (nominal && canRun60 ? 60 : 30)
    if fps > ceiling {
      fps = ceiling
      goodWindows = 0
    }

    if let start = windowStart {
      intervals += 1
      if time - start >= 1, let load = readLoad() {
        let source = Double(intervals) / (time - start)
        adapt(load:load, source:source, ceiling:ceiling)
        intervals = 0
        windowStart = time
      }
    } else { windowStart = time }

    // Carry fractional frame intervals across deadlines (e.g. 50 -> 30).
    // There is at most one offer per actual sample and no catch-up loop.
    let period = 1 / Double(fps)
    if fps != oldRate { deadline = nil }
    if let due = deadline, time + 0.001 < due { return false }
    let next = (deadline ?? time) + period
    deadline = next > time + 0.001 ? next : time + period
    return true
  }

  private mutating func adapt(load: PreviewLoad, source: Double, ceiling: Int) {
    lowSourceWindows = source < 52 ? lowSourceWindows + 1 : 0
    slowWindows = load.overloaded ? slowWindows + 1 : 0
    goodWindows = load.clear && ceiling >= 30 ? goodWindows + 1 : 0
    if slowWindows >= 2 {
      if fps == 60 { fps = 30 }
      else { reduction = min(2, reduction + 1) }
      goodWindows = 0
      slowWindows = 0
    } else if fps == 60 && lowSourceWindows >= 2 {
      fps = 30
      goodWindows = 0
    } else if fps == 15 && ceiling >= 30 {
      fps = 30
      goodWindows = 0
    } else if reduction > 0 {
      if goodWindows >= 5 {
        reduction -= 1
        goodWindows = 0
      }
    } else if ceiling == 60 && source >= 57 {
      if goodWindows >= 4 { fps = 60 }
    } else { goodWindows = 0 }
  }
}
