// Owned by frame.session. Even a rejected start cannot be replayed later.
struct RecordingIDs {
  private var last = 0
  private(set) var current: Int?

  mutating func begin(_ id: Int) -> Bool {
    guard id > last else { return false }
    last = id
    guard current == nil else { return false }
    current = id
    return true
  }

  @discardableResult
  mutating func end(_ id: Int) -> Bool {
    guard current == id else { return false }
    current = nil
    return true
  }
}

// Source times are for validation only. The writers receive the original CMTime.
struct TrackTiming {
  enum Decision { case accept, reject, discontinuity }
  private(set) var last: Double?
  #if DEBUG
  private var interval = 0.0
  private(set) var gaps = 0
  #endif

  func stalled(at time: Double) -> Bool {
    guard let last else { return false }
    return time - last > 2
  }

  mutating func observe(_ time: Double, duration: Double) -> Decision {
    guard time.isFinite else { return .reject }
    if let last {
      let delta = time - last
      if delta < -0.5 || delta > 2 {
        #if DEBUG
        gaps += 1
        #endif
        return .discontinuity
      }
      guard delta > 0 else { return .reject }
      #if DEBUG
      if interval > 0 && delta > interval * 1.5 + 0.001 { gaps += 1 }
      #endif
    }
    last = time
    #if DEBUG
    interval = duration.isFinite && duration > 0 ? duration : 0
    #endif
    return .accept
  }
}

// Each queue owns its own counter. Sporadic drops do not accumulate into a stop.
struct RecordingPressure {
  private var start: Double?
  private var burst = 0
  private var previous = -Double.infinity
  private var nextSignal = -Double.infinity
  #if DEBUG
  private(set) var video = 0
  private(set) var audio = 0
  #endif
  private(set) var stopped = false
  enum Action { case none, reducePreview, stop }

  mutating func reject(video: Bool, now: Double) -> Action {
    #if DEBUG
    if video { self.video += 1 } else { audio += 1 }
    #endif
    guard !stopped else { return .none }
    if now - previous > 0.5 {
      start = now
      burst = 0
    }
    previous = now
    burst += 1
    if let start, now - start >= 3 {
      if burst >= 30 {
        stopped = true
        return .stop
      }
      self.start = now
      burst = 0
    }
    guard now >= nextSignal else { return .none }
    nextSignal = now + 1
    return .reducePreview
  }
}
