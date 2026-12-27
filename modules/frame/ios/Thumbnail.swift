import CoreImage
import ExpoModulesCore
import UIKit

public class FrameThumbnailModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FrameThumbnail")
    View(Thumbnail.self) {
      Prop("look") { (view:Thumbnail, name:String) in view.name = name }
    }
  }
}

final class Thumbnail: ExpoView {
  private static let visible = NSHashTable<Thumbnail>.weakObjects()
  private static let worker = DispatchQueue(label:"frame.thumbnails",qos:.utility,autoreleaseFrequency:.workItem)
  private static var rendering = false
  private static var lastBatch = 0.0
  private let picture = UIImageView()
  var name = "" {
    didSet { if oldValue != name { picture.image = nil } }
  }
  required init(appContext:AppContext? = nil) {
    super.init(appContext:appContext)
    picture.contentMode = .scaleAspectFill
    picture.clipsToBounds = true
    addSubview(picture)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    picture.frame = bounds
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { Self.visible.remove(self); picture.image = nil }
    else { Self.visible.add(self) }
  }

  // A mounted reel may be clipped by its scroll view or hidden by an ancestor.
  private func visibility() -> (visible: Bool, scrolling: Bool) {
    guard let window, !bounds.isEmpty else { return (false,false) }
    var region = convert(bounds,to:window).intersection(window.bounds)
    var ancestor: UIView? = self
    var scrolling = false
    while let view = ancestor {
      if view.isHidden || view.alpha <= 0.01 || region.isEmpty { return (false,false) }
      if let scroll = view as? UIScrollView {
        scrolling = scrolling || scroll.isTracking || scroll.isDragging || scroll.isDecelerating
      }
      if view.clipsToBounds { region = region.intersection(view.convert(view.bounds,to:window)) }
      ancestor = view.superview
    }
    return (!region.isEmpty,scrolling)
  }

  // The caller holds one slot through main-thread publication, including early exits.
  static func update(_ source:CIImage, context:CIContext, renderer:PreviewRenderer,
                     epoch:UUID, completion:@escaping () -> Void) {
    dispatchPrecondition(condition:.onQueue(.main))
    guard !rendering, renderer.allowsThumbnail(epoch) else { completion(); return }
    var scrolling = false
    let cells = visible.allObjects.filter { cell in
      let state = cell.visibility()
      if !state.visible && cell.picture.image != nil { cell.picture.image = nil }
      scrolling = scrolling || state.scrolling
      return state.visible
    }
    let now = CACurrentMediaTime()
    guard !cells.isEmpty, !scrolling || now - lastBatch >= 0.5 else { completion(); return }
    lastBatch = now
    let names = cells.map { $0.name }
    rendering = true
    worker.async {
      let scale = min(1,164 / min(source.extent.width,source.extent.height))
      let small = source.transformed(by:CGAffineTransform(scaleX:scale,y:scale),highQualityDownsample:true)
      guard renderer.allowsThumbnail(epoch),
            let pixels = context.createCGImage(small, from:small.extent, format:.RGBA8, colorSpace:Grade.space) else {
        DispatchQueue.main.async { rendering = false; completion() }
        return
      }
      // Release the camera-backed source before a cold LUT load. Only the
      // small sRGB image crosses this boundary on the same serial worker.
      worker.async {
        let base = CIImage(cgImage:pixels)
        let images = names.map { name -> CGImage? in
          guard renderer.allowsThumbnail(epoch), ProcessInfo.processInfo.thermalState.rawValue < 2 else { return nil }
          if name.isEmpty { return pixels }
          // Candidates always show the individual cube at 100%, without
          // the current selection's mix or film. Original uses the same pixels.
          guard let cube = try? Grade.load(name), renderer.allowsThumbnail(epoch) else { return nil }
          return context.createCGImage(cube.apply(base),from:base.extent,format:.RGBA8,colorSpace:Grade.space)
        }
        DispatchQueue.main.async {
          defer { rendering = false; completion() }
          guard renderer.allowsThumbnail(epoch) else { return }
          for (index,cell) in cells.enumerated() where cell.name == names[index] && cell.visibility().visible {
            if let image = images[index] { cell.picture.image = UIImage(cgImage:image) }
          }
        }
      }
    }
  }
}
