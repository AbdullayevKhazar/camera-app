import Foundation

enum FocusAction { case tap, lock, unlock }

struct FocusPolicy {
  let focus: Bool
  let exposure: Bool
  let lockFocus: Bool
  let lockExposure: Bool

  init(manualFocus: Bool, customExposure: Bool, recording: Bool,
       pointFocus: Bool, pointExposure: Bool, canLockFocus: Bool, canLockExposure: Bool) {
    focus = pointFocus && !manualFocus
    exposure = pointExposure && !customExposure && !recording
    lockFocus = focus && canLockFocus && !recording
    lockExposure = exposure && canLockExposure
  }

  enum Rotation { case portrait, upsideDown, left, right }

  static func sensor(_ p: CGPoint, in rect: CGRect, rotation: Rotation, mirrored: Bool) -> CGPoint? {
    guard !rect.isEmpty, rect.contains(p) else { return nil }
    let u = (p.x - rect.minX) / rect.width
    let x = mirrored ? 1 - u : u
    let y = (p.y - rect.minY) / rect.height
    switch rotation {
    case .right: return CGPoint(x:x,y:y)
    case .left: return CGPoint(x:1-x,y:1-y)
    case .portrait: return CGPoint(x:y,y:1-x)
    case .upsideDown: return CGPoint(x:1-y,y:x)
    }
  }
}
