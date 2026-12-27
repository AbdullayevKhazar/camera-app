// Only frame.session mutates this policy. Input snapshots come from the view.
struct SessionRequest: Equatable {
  var cameraID = ""
  var mounted = false
  var foreground = false
  var requested = false
  var enabled: Bool { mounted && foreground && requested && !cameraID.isEmpty }
}

struct SessionPolicy {
  enum State: String { case idle, configuring, starting, running, interrupted, recovering, stopping, failed }
  enum Action { case wait, deny, interrupt, configure, start, resume }
  private(set) var state = State.idle
  private(set) var request = SessionRequest()
  private(set) var revision = 0
  private(set) var attempts = 0
  private(set) var pending: Int?
  private var serial = 0
  private var runningSince: Double?
  #if DEBUG
  private var recoveryStart: Double?
  #endif

  mutating func update(_ request: SessionRequest, revision: Int) {
    pending = nil
    if !request.enabled || self.request.cameraID != request.cameraID {
      attempts = 0
      runningSince = nil
    }
    self.request = request
    self.revision = revision
  }

  mutating func transition(_ next: State, now: Double) {
    guard next != state else { return }
    if state == .running, let runningSince, now - runningSince >= 5 { attempts = 0 }
    runningSince = next == .running ? now : nil
    if next != .recovering { pending = nil }
    #if DEBUG
    print("[session] \(state) -> \(next)")
    if (next == .interrupted || next == .recovering) && recoveryStart == nil { recoveryStart = now }
    if next == .running || next == .failed || next == .idle {
      if let recoveryStart { print("[session] recovery seconds=\(now - recoveryStart)") }
      recoveryStart = nil
    }
    #endif
    state = next
  }

  func action(authorized: Bool, interrupted: Bool, finishing: Bool, configured: Bool, running: Bool) -> Action {
    guard request.enabled, pending == nil, state != .failed, state != .stopping else { return .wait }
    guard authorized else { return .deny }
    if interrupted { return .interrupt }
    if finishing { return .wait }
    if !configured { return .configure }
    if !running { return state == .starting ? .wait : .start }
    return state == .running ? .wait : .resume
  }

  // A successful start followed immediately by another error uses the same budget.
  mutating func retry() -> (ticket: Int, delay: Double)? {
    guard state == .recovering, request.enabled, pending == nil, attempts < 3 else { return nil }
    let delay = [0.25, 1.0, 2.0][attempts]
    attempts += 1
    serial += 1
    pending = serial
    return (serial,delay)
  }

  mutating func claim(_ ticket: Int) -> Bool {
    guard request.enabled, state == .recovering, pending == ticket else { return false }
    pending = nil
    return true
  }
}
