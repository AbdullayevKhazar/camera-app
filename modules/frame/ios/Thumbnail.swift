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
  private static let worker = DispatchQueue(label:"frame.thumbnails",qos:.utility)
  private static var rendering = false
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

  // Sample only on a cool, idle camera. Retain one source buffer at most.
  static func update(_ source:CIImage, context:CIContext) {
    dispatchPrecondition(condition:.onQueue(.main))
    guard !rendering else { return }
    let cells = visible.allObjects.filter { cell in
      guard let window = cell.window else { return false }
      return window.bounds.intersects(cell.convert(cell.bounds,to:window))
    }
    guard !cells.isEmpty else { return }
    let names = cells.map { $0.name }
    rendering = true
    worker.async {
      let scale = 144 / max(source.extent.width,source.extent.height)
      let small = source.transformed(by:CGAffineTransform(scaleX:scale,y:scale))
      guard let pixels = context.createCGImage(small,from:small.extent) else {
        DispatchQueue.main.async { rendering = false }
        return
      }
      let base = CIImage(cgImage:pixels)
      let images = names.map { name -> CGImage? in
        if name.isEmpty { return pixels }
        guard let cube = try? Grade.load(name) else { return nil }
        let output = base.applyingFilter("CIColorCube",parameters:[
          "inputCubeDimension":cube.n,"inputCubeData":cube.data])
        return context.createCGImage(output,from:base.extent)
      }
      DispatchQueue.main.async {
        for (index,cell) in cells.enumerated() where cell.name == names[index] && cell.window != nil {
          if let image = images[index] { cell.picture.image = UIImage(cgImage:image) }
        }
        rendering = false
      }
    }
  }
}
