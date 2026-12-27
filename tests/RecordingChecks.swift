// These checks run alongside the same pure Swift policy used by the camera.
var takes = RecordingIDs()
precondition(!takes.begin(0))
precondition(takes.begin(1))
precondition(!takes.begin(1) && !takes.begin(2))
precondition(!takes.end(2) && takes.current == 1)
precondition(takes.end(1))
precondition(!takes.end(1) && !takes.begin(2))
precondition(takes.begin(3))
precondition(!takes.end(1) && takes.current == 3)
precondition(takes.end(3))

for rate in [24.0, 25.0, 30.0, 59.94, 60.0] {
  var video = TrackTiming()
  let step = 1 / rate
  for i in 0..<3600 {
    let time = 98765.0 + Double(i) * step
    precondition(video.observe(time,duration:step) == .accept)
    precondition(video.last == time)
  }
  precondition(video.gaps == 0)
  let last = video.last!
  precondition(video.observe(last,duration:step) == .reject)
  precondition(video.observe(.nan,duration:step) == .reject)
  precondition(video.observe(last-step,duration:step) == .reject)
  precondition(video.last == last)
  precondition(video.observe(last+2*step,duration:step) == .accept && video.gaps == 1)
  precondition(video.observe(last+3,duration:step) == .discontinuity)
  precondition(video.observe(last-1,duration:step) == .discontinuity)
}

var audio = TrackTiming()
let packet = 1024.0 / 48000
precondition(!audio.stalled(at:17))
precondition(audio.observe(17.32,duration:packet) == .accept)
precondition(audio.observe(17.32 + packet,duration:packet) == .accept)
precondition(audio.observe(17.32 + 3*packet,duration:packet) == .accept)
precondition(audio.gaps == 1)
precondition(!audio.stalled(at:18))
precondition(audio.stalled(at:20))

var pressure = RecordingPressure()
precondition(pressure.reject(video:true,now:0) == .reducePreview)
precondition(pressure.reject(video:false,now:0.1) == .none)
precondition(pressure.video == 1 && pressure.audio == 1)
for i in 1...30 {
  precondition(pressure.reject(video:true,now:Double(i)*0.4) != .stop)
}
for i in 0..<90 {
  precondition(pressure.reject(video:false,now:20 + Double(i)/30) != .stop)
}
precondition(pressure.reject(video:true,now:23) == .stop)
precondition(pressure.reject(video:true,now:24) == .none)
pressure = RecordingPressure()
precondition(pressure.video == 0 && pressure.audio == 0 && !pressure.stopped)
