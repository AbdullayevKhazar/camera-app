// Executed on macOS with the production Film and Grade sources. One exact
// lattice point keeps this check independent of interpolation differences.
let contextGrade = Grade(device:MTLCreateSystemDefaultDevice())
let pixel: [Float] = [0.75, 0.375, 0.125, 1]
let source = CIImage(bitmapData:pixel.withUnsafeBytes { Data($0) }, bytesPerRow:16,
                     size:CGSize(width:1,height:1), format:.RGBAf, colorSpace:Grade.space)

func verifyGrade(_ id: String, _ path: String, _ target: [Float]) throws {
  let url = URL(fileURLWithPath:path)
  let file = url.deletingPathExtension().lastPathComponent + ".lut33"
  let bundled = URL(fileURLWithPath:"modules/frame/ios/LUTs/" + file)
  precondition(Cube.validStem(id) && Cube.validStem(url.deletingPathExtension().lastPathComponent))
  for invalid in [url.absoluteString, bundled.absoluteString, url.path, bundled.path, file, "../Noir"] {
    precondition(!Cube.validStem(invalid) && (try? Grade.load(invalid)) == nil)
  }
  precondition((try? Cube(url)) == nil)
  let binary = try Cube(bundled)
  precondition(binary.cost == 33*33*33*16)
  var live = contextGrade
  live.look = Grade.Look(id:id, cube:binary)
  for amount in [0.0, 0.25, 0.5, 0.75, 1.0] {
    live.options = ["compare":1, "mix":1-amount]
    let snapshot = live.forCapture(mix:amount)
    precondition(!live.hasProcessing && snapshot.appliedID == id)
    precondition(snapshot.hasProcessing == (amount > 0))
    var result = [Float](repeating:0,count:4)
    result.withUnsafeMutableBytes { bytes in
      snapshot.context.render(snapshot.apply(source), toBitmap:bytes.baseAddress!,
        rowBytes:16, bounds:source.extent, format:.RGBAf, colorSpace:Grade.space)
    }
    for channel in 0..<3 {
      let expected = pixel[channel] + Float(amount) * (target[channel] - pixel[channel])
      precondition(abs(result[channel] - expected) < 0.003, "\(id) mix \(amount) channel \(channel)")
    }
  }
  let shutter = live
  live.look = nil
  live.options = ["mix":0, "Contrast":0.2]
  precondition(live.hasProcessing && live.appliedID.isEmpty && shutter.appliedID == id)
  live.options = ["mix":1]
  precondition(!live.hasProcessing)
}

extension CubeCache {
  func verifyBudgetAndPressure() throws {
    let url = URL(fileURLWithPath:"modules/frame/ios/LUTs/Cinema 35.lut33")
    let cube = try Cube(url)
    for i in 0..<budget / cube.cost {
      _ = try load(String(i)) { cube }
    }
    _ = try load("0") { fatalError("Cached key was reloaded") }
    _ = try load("extra") { cube }
    precondition(cost <= budget && ready["0"] != nil && ready["1"] == nil)
    _ = try load("in-flight") {
      trim(Notification(name:Notification.Name("pressure")))
      return cube
    }
    precondition(ready.isEmpty && cost == 0 && pending.isEmpty)

    DispatchQueue.concurrentPerform(iterations:8) { _ in
      do {
        let result = try self.load("same") { try Cube(url) }
        let again = try self.load("same") { fatalError("Duplicate load") }
        precondition(result === again)
      } catch { fatalError("Concurrent load failed") }
    }
    precondition(cost == cube.cost && pending.isEmpty)
  }
}
try CubeCache().verifyBudgetAndPressure()
