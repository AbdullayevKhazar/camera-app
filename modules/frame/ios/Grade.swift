import CoreImage
import Foundation
import Metal
#if canImport(UIKit)
import UIKit
#endif

enum EngineError: Error { case invalidCube, unavailable, failed }

final class Cube: NSObject {
  // Shipped .lut33 resources are CIColorCube's native little-endian RGBA
  // payloads. Their source pins and all samples are checked offline.
  static let bundledExtension = "lut33"
  let cost: Int
  private let parameters: [String:Any]
  // Match the converter's flat ASCII stems. No paths, extensions or URL schemes.
  private static let invalidCharacters = CharacterSet(charactersIn:
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -").inverted
  static func validStem(_ value: String) -> Bool {
    !value.isEmpty && value.rangeOfCharacter(from:invalidCharacters) == nil
  }

  fileprivate init(_ url: URL) throws {
    guard url.pathExtension == Self.bundledExtension else { throw EngineError.invalidCube }
    let size = 33
    let data = try NSData(contentsOf:url, options:.mappedIfSafe)
    guard data.length == size*size*size*4*MemoryLayout<Float>.stride else {
      throw EngineError.invalidCube
    }
    cost = data.length
    parameters = ["inputCubeDimension":size, "inputCubeData":data]
  }

  func apply(_ image: CIImage) -> CIImage {
    image.applyingFilter("CIColorCube", parameters:parameters)
  }
}

// Called only on the selection and thumbnail workers. Only requests for the
// same resource share a load lock. Never resolve URLs or read under state.
private final class CubeCache: NSObject {
  private final class Pending {
    let lock = NSLock()
    var result: Result<Cube, Error>?
    var cacheable = true // protected by state, including during a load
  }

  private struct Entry {
    let cube: Cube
    var used: UInt64
  }
  private let budget = 16*1024*1024
  private var cost = 0
  private var stamp: UInt64 = 0
  private var ready = [String:Entry]()
  private let state = NSLock()
  private var pending = [String:Pending]()

  override init() {
    super.init()
    #if canImport(UIKit)
    NotificationCenter.default.addObserver(self, selector:#selector(trim(_:)),
      name:UIApplication.didReceiveMemoryWarningNotification, object:nil)
    #endif
  }

  @objc private func trim(_ notification: Notification) {
    state.withLock {
      ready.removeAll()
      cost = 0
      for load in pending.values { load.cacheable = false }
    }
  }

  func load(_ key: String, read: () throws -> Cube) throws -> Cube {
    // Cache by stem so only a cold load needs a bundle lookup.
    state.lock()
    if let cube = ready[key]?.cube {
      stamp &+= 1
      ready[key]?.used = stamp
      state.unlock()
      return cube
    }
    let load = pending[key] ?? Pending()
    pending[key] = load
    state.unlock()

    return try load.lock.withLock {
      if let result = load.result { return try result.get() }
      let result = Result { try read() }
      load.result = result
      state.withLock {
        pending[key] = nil
        if load.cacheable, case .success(let cube) = result, cube.cost <= budget {
          // A hard payload limit makes eviction deterministic. Active grades
          // can still retain their own selected cube across an eviction.
          while cost + cube.cost > budget,
                let oldest = ready.min(by:{ $0.value.used < $1.value.used }) {
            cost -= oldest.value.cube.cost
            ready.removeValue(forKey:oldest.key)
          }
          stamp &+= 1
          ready[key] = Entry(cube:cube,used:stamp)
          cost += cube.cost
        }
      }
      return try result.get()
    }
  }
}

// Copies freeze the options and immutable cube while sharing the GPU resources.
struct Grade {
  static let space = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
  private static let cache = CubeCache()
  let context: CIContext
  let gpu: MTLCommandQueue?
  private var film = Film([:])
  var options = [String:Double]() {
    didSet {
      // The intensity dial changes only the dissolve, not the film graph.
      if oldValue["mix"] == nil || oldValue.count != options.count || options.contains(where: { key, value in
        key != "mix" && oldValue[key] != value
      }) { film = Film(options) }
    }
  }
  struct Look {
    let id: String
    let cube: Cube
  }
  var look: Look?
  var appliedID: String { look?.id ?? "" }
  private var mix: Double { min(1, max(0, options["mix"] ?? 1)) }
  init(device: MTLDevice?) {
    gpu = device?.makeCommandQueue()
    let options: [CIContextOption: Any] = [.workingColorSpace: Self.space,
      .outputColorSpace: Self.space, .cacheIntermediates: false]
    if let device { context = CIContext(mtlDevice:device,options:options) }
    else { context = CIContext(options:options) }
  }
  static func load(_ name:String) throws -> Cube {
    try cache.load(name) {
      guard Cube.validStem(name),
            let url = Bundle.main.url(forResource:name, withExtension:Cube.bundledExtension)
        else { throw EngineError.invalidCube }
      return try Cube(url)
    }
  }
  var hasProcessing: Bool {
    options["compare"] != 1 && (!film.isEmpty || (look != nil && mix > 0))
  }

  // A shutter command can overtake a React settings update. Pin the dial's
  // final value without mutating the feed. Hold-to-compare is preview-only.
  func forCapture(mix: Double) -> Grade {
    var snapshot = self
    if mix.isFinite && mix != self.mix { snapshot.options["mix"] = mix }
    if options["compare"] == 1 { snapshot.options["compare"] = 0 }
    return snapshot
  }

  // Preview and writer build independent graphs for a shared capture sample.
  mutating func shareGrainPhase() {
    if options["compare"] != 1 { film.shareGrainPhase() }
  }

  func apply(_ source: CIImage, previewScale: CGFloat = 1) -> CIImage {
    guard hasProcessing else { return source }
    var image = source
    if let look, mix > 0 {
      let graded = look.cube.apply(source)
      image = mix == 1 ? graded : source.applyingFilter("CIDissolveTransition",
        parameters:["inputTargetImage":graded,"inputTime":mix])
    }
    let result = image.cropped(to:source.extent)
    return film.isEmpty ? result : film.apply(result, previewScale:previewScale)
  }
}
