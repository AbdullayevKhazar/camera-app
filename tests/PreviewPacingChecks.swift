// Executed with the actual, platform-independent PreviewPacing.swift by npm test.
let healthy = PreviewLoad(offers:30, busy:0)
let overloaded = PreviewLoad(offers:30, busy:10)

func count(source: Double, capable: Bool, jitter: Bool = false) -> Int {
  var policy = PreviewPacing()
  var admitted = 0
  for i in 0..<Int(source * 12) {
    let time = Double(i) / source + (jitter && i % 2 == 1 ? 0.0004 : 0)
    let show = policy.select(time:time, canRun60:capable, nominal:true, hot:false) { healthy }
    if time >= 6 && show { admitted += 1 }
    precondition(!policy.select(time:time, canRun60:capable, nominal:true, hot:false) { healthy })
  }
  return admitted
}
for rate in [15,24,25,30] {
  precondition(count(source:Double(rate), capable:true) == rate * 6)
}
precondition(count(source:60, capable:false) == 180)
precondition(count(source:60, capable:true, jitter:true) == 360)
precondition(abs(count(source:59.94, capable:true) - 360) <= 2)
precondition(abs(count(source:50, capable:true) - 180) <= 1)
precondition(count(source:120, capable:true) == 360)

var policy = PreviewPacing()
var tick = 0
func advance(_ seconds: Int, load: PreviewLoad, hot: Bool = false, nominal: Bool = true) {
  for _ in 0..<(seconds * 60) {
    _ = policy.select(time:Double(tick) / 60, canRun60:true, nominal:nominal, hot:hot) { load }
    tick += 1
  }
}
advance(6, load:healthy)
precondition(policy.fps == 60)
advance(1, load:overloaded)
precondition(policy.fps == 60)
advance(1, load:overloaded)
precondition(policy.fps == 30 && policy.scale == 1)
advance(4, load:overloaded)
precondition(policy.fps == 30 && policy.scale == 0.70)
advance(4, load:healthy)
precondition(policy.scale == 0.70)
advance(1, load:healthy)
precondition(policy.scale == 0.85)
advance(5, load:healthy)
precondition(policy.scale == 1 && policy.fps == 30)
advance(5, load:healthy)
precondition(policy.fps == 60)
advance(1, load:healthy, nominal:false)
precondition(policy.fps == 30)
advance(1, load:healthy, hot:true)
advance(2, load:healthy)
precondition(policy.fps == 15)
advance(2, load:healthy)
precondition(policy.fps == 30)
precondition(!policy.select(time:.nan, canRun60:true, nominal:true, hot:false) { healthy })
precondition(policy.select(time:0, canRun60:true, nominal:true, hot:false) { healthy })
precondition(policy.fps == 30 && policy.scale == 1)
