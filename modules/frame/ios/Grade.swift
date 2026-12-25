import CoreImage
import Metal

enum EngineError: Error { case invalidCube, unavailable, failed }

final class Cube: NSObject {
  let n: Int
  let data: Data
  init(_ url: URL) throws {
    guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 32_000_000
      else { throw EngineError.invalidCube }
    var size = 0
    var rgba = [Float]()
    for line in try String(contentsOf: url, encoding: .utf8).split(whereSeparator: \.isNewline) {
      let parts = line.prefix(while: { $0 != "#" }).split(whereSeparator: \.isWhitespace)
      guard let key = parts.first, key != "TITLE" else { continue }
      if key == "LUT_3D_SIZE", size == 0, parts.count == 2,
         let value = Int(parts[1]), [17,33,65].contains(value) {
        size = value
        rgba.reserveCapacity(size*size*size*4)
      } else if key == "DOMAIN_MIN" || key == "DOMAIN_MAX" {
        guard parts.count == 4, parts.dropFirst().allSatisfy({ Float($0) == (key == "DOMAIN_MIN" ? 0 : 1) })
          else { throw EngineError.invalidCube }
      } else {
        guard parts.count == 3, rgba.count < size*size*size*4 else { throw EngineError.invalidCube }
        for part in parts {
          guard let v = Float(part), v.isFinite, abs(v) <= 16 else { throw EngineError.invalidCube }
          rgba.append(v)
        }
        rgba.append(1)
      }
    }
    guard size > 0, rgba.count == size*size*size*4 else { throw EngineError.invalidCube }
    n = size
    data = rgba.withUnsafeBytes { Data($0) }
  }
}

final class Grade {
  static let space = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
  static let cache = NSCache<NSURL, Cube>()
  let context: CIContext
  let gpu: MTLCommandQueue?
  var options = [String:Double]()
  var cube: Cube?
  init(device: MTLDevice?) {
    gpu = device?.makeCommandQueue()
    let options: [CIContextOption: Any] = [.workingColorSpace: Self.space,
      .outputColorSpace: Self.space, .cacheIntermediates: false]
    if let device { context = CIContext(mtlDevice:device,options:options) }
    else { context = CIContext(options:options) }
    Self.cache.totalCostLimit = 16*1024*1024
  }
  func select(_ name: String) throws {
    if name.isEmpty { cube = nil; return }
    cube = try Self.load(name)
  }
  static func load(_ name:String) throws -> Cube {
    guard let url = name.hasPrefix("file:") ? URL(string:name) : Bundle.main.url(forResource:name, withExtension:"cube"),
          url.isFileURL, url.pathExtension.lowercased() == "cube" else { throw EngineError.invalidCube }
    if let c = Self.cache.object(forKey:url as NSURL) { return c }
    let c = try Cube(url)
    Self.cache.setObject(c, forKey:url as NSURL, cost:c.data.count)
    return c
  }
  func apply(_ source: CIImage) -> CIImage {
    if options["compare"] == 1 { return source }
    var image = source
    let mix = options["mix"] ?? 1
    if let cube, mix > 0 {
      let graded = source.applyingFilter("CIColorCube", parameters:[
        "inputCubeDimension":cube.n, "inputCubeData":cube.data])
      image = mix == 1 ? graded : source.applyingFilter("CIDissolveTransition",
        parameters:["inputTargetImage":graded,"inputTime":mix])
    }
    return film(image.cropped(to:source.extent))
  }
}
