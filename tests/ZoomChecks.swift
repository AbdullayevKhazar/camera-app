// Foundation-only checks. No device, camera session or AVFoundation mock.
let physical = ZoomLimits(minimum:1, maximum:20, formatMaximum:8,
                          display:0.5, physical:true, videoActive:true)!
precondition(physical.target(50, recording:true) == 8)
precondition(physical.target(-5, recording:false) == 1)
precondition(physical.target(.nan, recording:false) == nil)
precondition(physical.optical == [1] && physical.multiplier == 0.5)
let virtual = ZoomLimits(minimum:1.5, maximum:10, formatMaximum:12,
                         display:nil, physical:false, videoActive:false)!
precondition(virtual.target(1, recording:false) == 1.5)
precondition(virtual.target(3, recording:true) == nil)
precondition(virtual.optical.isEmpty && virtual.multiplier == nil)
let fixed = ZoomLimits(minimum:1, maximum:1, formatMaximum:1,
                       display:0, physical:true, videoActive:true)!
precondition(!fixed.adjustable && !fixed.duringRecording && fixed.multiplier == nil)
precondition(ZoomLimits(minimum:0, maximum:1, formatMaximum:1,
                        display:1, physical:true, videoActive:true) == nil)

let pinch = ZoomPinch()
pinch.reset(1)
precondition(pinch.offer(scale:1.1,began:true,final:false) == 1)
for _ in 0..<100 { precondition(pinch.offer(scale:1.001,began:false,final:false) == nil) }
precondition(pinch.offer(scale:0.95,began:false,final:true) == nil)
let last = pinch.take(1)!
precondition(abs(last.scale - 1.1 * pow(CGFloat(1.001),100) * 0.95) < 0.000001 && last.final)
precondition(pinch.take(1) == nil && pinch.offer(scale:2,began:false,final:false) == nil)
precondition(pinch.offer(scale:2,began:true,final:false) == 1)
pinch.reset(2)
precondition(pinch.offer(scale:5,began:false,final:true) == nil)
precondition(pinch.offer(scale:1.2,began:true,final:false) == 2)
precondition(pinch.take(1) == nil && pinch.take(2)?.scale == 1.2)
pinch.reset(nil)
precondition(pinch.offer(scale:1,began:true,final:false) == nil)
