// Run with the same pure state and retry policy used by frame.session.
var policy = SessionPolicy()
var request = SessionRequest(cameraID:"back",mounted:true,foreground:true,requested:true)
func action(authorized: Bool = true, interrupted: Bool = false, finishing: Bool = false,
            configured: Bool = true, running: Bool = false) -> SessionPolicy.Action {
  policy.action(authorized:authorized,interrupted:interrupted,finishing:finishing,
                configured:configured,running:running)
}

precondition(action() == .wait)
policy.update(request,revision:1)
precondition(action(authorized:false) == .deny)
precondition(action(configured:false) == .configure)
policy.transition(.configuring,now:0)
precondition(action() == .start)
policy.transition(.starting,now:0.1)
precondition(action() == .wait)
precondition(action(running:true) == .resume)
policy.transition(.running,now:0.2)
precondition(action(running:true) == .wait)
precondition(action(interrupted:true,running:true) == .interrupt)
policy.transition(.interrupted,now:1)
precondition(action(finishing:true) == .wait)
precondition(action(running:true) == .resume)
precondition(action() == .start)

policy.transition(.recovering,now:2)
let obsolete = policy.retry()!
precondition(policy.retry() == nil && action() == .wait)
request.cameraID = "front"
policy.update(request,revision:2)
precondition(!policy.claim(obsolete.ticket))
precondition(policy.attempts == 0)
for (index,delay) in [0.25,1.0,2.0].enumerated() {
  policy.transition(.recovering,now:Double(index)+3)
  let retry = policy.retry()!
  precondition(retry.delay == delay)
  precondition(policy.claim(retry.ticket))
  precondition(!policy.claim(retry.ticket))
  // A rapid start/error cycle must not refresh the retry budget.
  policy.transition(.running,now:Double(index)+3.1)
}
policy.transition(.recovering,now:6)
precondition(policy.retry() == nil)
policy.transition(.failed,now:6)
precondition(action() == .wait)

let gates: [WritableKeyPath<SessionRequest,Bool>] = [\.mounted, \.foreground, \.requested]
for key in gates {
  request[keyPath:key] = false
  policy.update(request,revision:policy.revision+1)
  policy.transition(.stopping,now:7)
  policy.transition(.idle,now:7)
  precondition(action() == .wait && policy.retry() == nil)
  request[keyPath:key] = true
  policy.update(request,revision:policy.revision+1)
  precondition(action() == .start)
  policy.transition(.recovering,now:8)
  let retry = policy.retry()!
  policy.transition(.interrupted,now:8.1)
  precondition(!policy.claim(retry.ticket))
}
policy.transition(.running,now:9)
policy.transition(.recovering,now:15)
precondition(policy.retry()?.delay == 0.25)
