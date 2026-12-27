import CoreGraphics
import Foundation
import ImageIO
import Photos

// The filenames are the journal. Only unsaved resources remain, even if the app
// exits between two Photos transactions. Never persist a sandbox absolute path.
final class CaptureInbox {
  static let queue = DispatchQueue(label:"frame.photos-library",qos:.utility)
  private static let lock = NSLock()
  private static var writing = Set<String>()
  private let id = UUID().uuidString
  let main: URL
  let original: URL

  private static func root() throws -> URL {
    let support = try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,
                                               appropriateFor:nil,create:true)
    var folder = support.appendingPathComponent("FramePending",isDirectory:true)
    try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
    var flags = URLResourceValues()
    flags.isExcludedFromBackup = true
    try folder.setResourceValues(flags)
    return folder
  }

  init(video: Bool) throws {
    let root = try Self.root()
    let ext = video ? "mov" : "jpg"
    main = root.appendingPathComponent("\(id).main.\(ext)")
    original = root.appendingPathComponent("\(id).original.\(ext)")
    _ = Self.lock.withLock { Self.writing.insert(id) }
  }

  // A remounted camera must not import an open writer or half of an active pair.
  func close() { _ = Self.lock.withLock { Self.writing.remove(id) } }
  deinit { close() }

  private static func key(_ url: URL) -> (String,String)? {
    let parts = url.lastPathComponent.components(separatedBy:".")
    guard parts.count == 3, UUID(uuidString:parts[0]) != nil,
          ["main","original"].contains(parts[1]), ["jpg","mov"].contains(parts[2]),
          !lock.withLock({ writing.contains(parts[0]) }) else { return nil }
    return (parts[0],parts[1])
  }

  static func pending() throws -> [[String:String]] {
    let files = try FileManager.default.contentsOfDirectory(at:root(),includingPropertiesForKeys:[.creationDateKey])
    var groups = [String:[String:String]]()
    var dates = [String:Date]()
    for url in files {
      guard let (id,role) = key(url) else { continue }
      groups[id,default:[:]][role] = url.absoluteString
      let created = try url.resourceValues(forKeys:[.creationDateKey]).creationDate ?? .distantPast
      dates[id] = min(dates[id] ?? created,created)
    }
    return groups.keys.sorted { (dates[$0] ?? .distantPast) < (dates[$1] ?? .distantPast) }.compactMap { id in
      guard let pair = groups[id], let file = pair["main"] ?? pair["original"] else { return nil }
      var job = ["file":file]
      if pair["main"] != nil { job["original"] = pair["original"] }
      return job
    }
  }

  // PhotoKit cannot move a file while the gallery is decoding it. Close the
  // source first and expose only a small, replaceable cache image to React.
  private static func thumbnail(_ url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL,nil) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source,0,[
      kCGImageSourceCreateThumbnailFromImageAlways:true,
      kCGImageSourceCreateThumbnailWithTransform:true,
      kCGImageSourceThumbnailMaxPixelSize:160
    ] as CFDictionary)
  }

  private static func cache(_ image: CGImage) -> String? {
    let manager = FileManager.default
    let folder = manager.temporaryDirectory.appendingPathComponent("FrameGallery",isDirectory:true)
    try? manager.createDirectory(at:folder,withIntermediateDirectories:true)
    let previous = (try? manager.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil)) ?? []
    let url = folder.appendingPathComponent(UUID().uuidString + ".jpg")
    guard let output = CGImageDestinationCreateWithURL(url as CFURL,"public.jpeg" as CFString,1,nil) else { return nil }
    CGImageDestinationAddImage(output,image,nil)
    guard CGImageDestinationFinalize(output) else { return nil }
    for old in previous where old.pathExtension == "jpg" { try? manager.removeItem(at:old) }
    return url.absoluteString
  }

  static func transfer(_ uri: String, discard: Bool) throws -> String? {
    dispatchPrecondition(condition:.onQueue(queue))
    guard let url = URL(string:uri), url.isFileURL, key(url) != nil,
          url.standardizedFileURL == (try root()).appendingPathComponent(url.lastPathComponent).standardizedFileURL
    else { throw EngineError.unavailable }
    do {
      let flags = try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey])
      guard flags.isRegularFile == true, flags.isSymbolicLink != true else { throw EngineError.unavailable }
      if discard {
        try FileManager.default.removeItem(at:url)
        return nil
      }
    } catch let error as CocoaError where discard && (error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile) {
      return nil // Already moved or discarded before the JS acknowledgement.
    }
    let preview = url.lastPathComponent.hasSuffix(".main.jpg") ? autoreleasepool { thumbnail(url) } : nil
    // Hand off ownership in the Photos transaction. A rejected transaction
    // leaves the source in the inbox. Never unlink it from JS after an await.
    try PHPhotoLibrary.shared().performChangesAndWait {
      let options = PHAssetResourceCreationOptions()
      options.shouldMoveFile = true
      PHAssetCreationRequest.forAsset().addResource(with:url.pathExtension == "mov" ? .video : .photo,
                                                    fileURL:url,options:options)
    }
    return preview.flatMap(cache)
  }
}
