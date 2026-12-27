import CoreImage

// One immutable set of parameters per Grade snapshot. Only the phase changes
// between samples. No mutable filters are shared across camera workers.
struct Film {
  private typealias Parameters = [String:Any]
  private var colorSteps: [(String, Parameters)] = []
  private let bloom: Parameters?
  private let halation: Parameters?
  private let vignette: CIImage?
  private let fade: Parameters?
  private let grain: Parameters?
  private var grainPhase: CGPoint?

  var isEmpty: Bool {
    colorSteps.isEmpty && bloom == nil && halation == nil && vignette == nil && fade == nil && grain == nil
  }

  init(_ options: [String:Double]) {
    func v(_ name: String) -> Double { options[name] ?? 0 }
    func strength(_ name: String) -> CGFloat {
      let value = v(name)
      return value.isFinite ? CGFloat(min(1,max(0,value))) : 0
    }

    let diffusion = strength("Bloom") * 0.16
    bloom = diffusion > 0 ? [
      "inputRVector":CIVector(x:diffusion,y:0,z:0,w:0),
      "inputGVector":CIVector(x:0,y:diffusion,z:0,w:0),
      "inputBVector":CIVector(x:0,y:0,z:diffusion,w:0)
    ] : nil
    let warmth = strength("Halation")
    halation = warmth > 0 ? [
      "inputRVector":Self.luma(0.085 * warmth),
      "inputGVector":Self.luma(0.014 * warmth),
      "inputBVector":Self.luma(0.003 * warmth)
    ] : nil

    // Smoothstep falloff in normalized elliptical coordinates, in linear light.
    let depth = strength("Vignette") * 0.66
    vignette = depth > 0 ? Self.radial?.applyingFilter("CIColorPolynomial",
      parameters:Self.polynomial(1,0,-3*depth,2*depth)) : nil

    // Encoded toe x + lift*(1-x)^3 preserves white and stays monotonic.
    let lift = strength("Fade") * 0.08
    fade = lift > 0 ? Self.polynomial(lift,1-3*lift,3*lift,-lift) : nil

    // The mask peaks in the midtones and vanishes at black and white.
    let amount = strength("Grain") * 0.24
    grain = amount > 0 ? Self.polynomial(0,4*amount,-4*amount,0) : nil

    if v("Contrast") != 0 || v("Saturation") != 0 {
      add("CIColorControls",parameters:["inputContrast":1+v("Contrast"),"inputSaturation":1+v("Saturation")])
    }
    if v("Temperature") != 0 {
      add("CITemperatureAndTint",parameters:["inputNeutral":CIVector(x:6500,y:0),
        "inputTargetNeutral":CIVector(x:6500-2600*v("Temperature"),y:0)])
    }
    let roll = v("Roll-off")*0.13
    if roll > 0 {
      add("CIToneCurve",parameters:["inputPoint0":CIVector(x:0,y:0),
        "inputPoint1":CIVector(x:0.25,y:0.25),"inputPoint2":CIVector(x:0.5,y:0.5),
        "inputPoint3":CIVector(x:0.75,y:0.75-roll*0.25),"inputPoint4":CIVector(x:1,y:1-roll)])
    }
    if v("Shadows") != 0 {
      let t = v("Shadows")*0.08
      add("CIColorMatrix",parameters:["inputRVector":CIVector(x:1+t,y:0,z:0,w:0),
        "inputBVector":CIVector(x:0,y:0,z:1-t,w:0),"inputBiasVector":CIVector(x:-t,y:0,z:t,w:0)])
    }
  }

  private mutating func add(_ filter: String, parameters: Parameters) {
    colorSteps.append((filter,parameters))
  }

  private static func polynomial(_ a: CGFloat, _ b: CGFloat, _ c: CGFloat, _ d: CGFloat) -> Parameters {
    let coefficients = CIVector(x:a,y:b,z:c,w:d)
    return ["inputRedCoefficients":coefficients,"inputGreenCoefficients":coefficients,
            "inputBlueCoefficients":coefficients]
  }

  private static func luma(_ gain: CGFloat) -> CIVector {
    CIVector(x:0.2126*gain,y:0.7152*gain,z:0.0722*gain,w:0)
  }

  private static func mask(_ gain: CGFloat, _ bias: CGFloat) -> Parameters {
    let weights = luma(gain)
    return ["inputRVector":weights,"inputGVector":weights,"inputBVector":weights,
            "inputBiasVector":CIVector(x:bias,y:bias,z:bias,w:0)]
  }

  private static let highlights = mask(1/0.64,-0.36/0.64)
  private static let darkReceiver = mask(-1/0.32,1)
  private static let luminance = mask(1,0)
  private static let radial = CIFilter(name:"CIRadialGradient",parameters:[
    "inputCenter":CIVector(x:0,y:0),"inputRadius0":180,"inputRadius1":724,
    "inputColor0":CIColor.black,"inputColor1":CIColor.white
  ])?.outputImage

  // Average three independent samples for a softer distribution. The generator
  // also randomizes alpha, so force an opaque, neutral texture before blending.
  private static let noise: CIImage? = {
    let mean = CIVector(x:1/3,y:1/3,z:1/3,w:0)
    return CIFilter(name:"CIRandomGenerator")?.outputImage?.applyingFilter("CIColorMatrix",parameters:[
      "inputRVector":mean,"inputGVector":mean,"inputBVector":mean,
      "inputAVector":CIVector(x:0,y:0,z:0,w:0),"inputBiasVector":CIVector(x:0,y:0,z:0,w:1)
    ])
  }()

  private static func phase() -> CGPoint {
    CGPoint(x:Int.random(in:0..<4096),y:Int.random(in:0..<4096))
  }

  mutating func shareGrainPhase() {
    if grain != nil { grainPhase = Self.phase() }
  }

  // Extract before reducing so small, bright lights survive. Only the light
  // field is reduced. Both effects consume the same bounded blur graph.
  private func diffuse(_ linear: CIImage, rect: CGRect, shortEdge: CGFloat) -> CIImage {
    let key = linear.applyingFilter("CIColorMatrix",parameters:Self.highlights)
      .applyingFilter("CIColorClamp")
    let lights = linear.applyingFilter("CIMultiplyBlendMode",parameters:["inputBackgroundImage":key])
    let ratio = min(1,540 / shortEdge)
    let down = CGAffineTransform(scaleX:ratio,y:ratio)
    let small = ratio < 1
      ? lights.clampedToExtent().transformed(by:down,highQualityDownsample:true)
      : lights.clampedToExtent()
    let blurred = small.applyingGaussianBlur(sigma:shortEdge * ratio / 108)
      .cropped(to:rect.applying(down))
    let field = ratio < 1
      ? blurred.clampedToExtent().transformed(by:down.inverted()).cropped(to:rect)
      : blurred
    var result = linear
    if let bloom {
      let scatter = field.applyingFilter("CIColorMatrix",parameters:bloom)
      result = scatter.applyingFilter("CIScreenBlendMode",parameters:["inputBackgroundImage":result])
    }
    if let halation {
      // Only a dark surface near a bright source can receive the warm fringe.
      let receiver = linear.applyingFilter("CIColorMatrix",parameters:Self.darkReceiver)
        .applyingFilter("CIColorClamp")
      let fringe = field.applyingFilter("CIColorMatrix",parameters:halation)
        .applyingFilter("CIMultiplyBlendMode",parameters:["inputBackgroundImage":receiver])
      result = fringe.applyingFilter("CIScreenBlendMode",parameters:["inputBackgroundImage":result])
    }
    return result
  }

  func apply(_ input: CIImage, previewScale: CGFloat) -> CIImage {
    let rect = input.extent
    let shortEdge = min(rect.width,rect.height)
    guard !isEmpty, shortEdge.isFinite, shortEdge > 0 else { return input }
    var image = input
    for (filter,parameters) in colorSteps {
      image = image.applyingFilter(filter,parameters:parameters)
    }
    // Grade's working space and LUTs are encoded sRGB. Share one round trip
    // across the optical effects, leaving display-referred controls outside.
    if bloom != nil || halation != nil || vignette != nil {
      image = image.applyingFilter("CISRGBToneCurveToLinear")
      if bloom != nil || halation != nil {
        image = diffuse(image,rect:rect,shortEdge:shortEdge)
      }
      if let vignette {
        let fit = CGAffineTransform(translationX:rect.midX,y:rect.midY)
          .scaledBy(x:rect.width/1024,y:rect.height/1024)
        let falloff = vignette.transformed(by:fit).cropped(to:rect)
        image = image.applyingFilter("CIMultiplyBlendMode",parameters:["inputBackgroundImage":falloff])
      }
      image = image.applyingFilter("CILinearToSRGBToneCurve").cropped(to:rect)
    }
    if let fade {
      image = image.applyingFilter("CIColorPolynomial",parameters:fade)
    }
    if let grain, let noise = Self.noise {
      // Match normalized pitch and phase across the preview and writer.
      // The minimum pitch is one source pixel, scaled just once for preview.
      let pitch = max(previewScale,shortEdge / 900)
      let offset = grainPhase ?? Self.phase()
      let transform = CGAffineTransform(translationX:rect.minX,y:rect.minY)
        .scaledBy(x:pitch,y:pitch).translatedBy(x:offset.x,y:offset.y)
      let texture = noise.transformed(by:transform).cropped(to:rect)
      let overlay = texture.applyingFilter("CIOverlayBlendMode",parameters:["inputBackgroundImage":image])
      let envelope = image.applyingFilter("CIColorMatrix",parameters:Self.luminance)
        .applyingFilter("CIColorPolynomial",parameters:grain)
      image = overlay.applyingFilter("CIBlendWithMask",parameters:[
        "inputBackgroundImage":image,"inputMaskImage":envelope])
    }
    return image
  }
}
