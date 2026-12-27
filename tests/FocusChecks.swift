let fit = CGRect(x:0,y:80,width:320,height:480)
let target = CGPoint(x:80,y:128)
for (orientation,x,y) in [(FocusPolicy.Rotation.right,0.25,0.1),(.left,0.75,0.9),
                         (.portrait,0.1,0.75),(.upsideDown,0.9,0.25)] {
  let actual = FocusPolicy.sensor(target,in:fit,rotation:orientation,mirrored:false)!
  precondition(abs(Double(actual.x)-x) < 1e-6 && abs(Double(actual.y)-y) < 1e-6)
  let mirror = FocusPolicy.sensor(CGPoint(x:240,y:128),in:fit,rotation:orientation,mirrored:true)
  precondition(mirror == actual)
  precondition(FocusPolicy.sensor(.zero,in:fit,rotation:orientation,mirrored:false) == nil)
  precondition(FocusPolicy.sensor(CGPoint(x:320,y:560),in:fit,rotation:orientation,mirrored:true) == nil)
}
for manual in [false,true] {
  for custom in [false,true] {
    for recording in [false,true] {
      let allowed = FocusPolicy(manualFocus:manual,customExposure:custom,recording:recording,
        pointFocus:true,pointExposure:true,canLockFocus:true,canLockExposure:true)
      precondition(allowed.focus == !manual)
      precondition(allowed.exposure == (!custom && !recording))
      precondition(allowed.lockFocus == (!manual && !recording))
      precondition(allowed.lockExposure == allowed.exposure)
    }
  }
}
let partial = FocusPolicy(manualFocus:false,customExposure:false,recording:false,
  pointFocus:true,pointExposure:true,canLockFocus:true,canLockExposure:false)
precondition(partial.lockFocus && !partial.lockExposure && partial.exposure)
