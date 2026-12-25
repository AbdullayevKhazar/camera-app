import CoreImage

extension Grade {
  func film(_ input:CIImage)->CIImage {
    var image = input
    let rect = input.extent
    let scale = rect.width / 1080
    func v(_ name:String)->Double { options[name] ?? 0 }
    if v("Contrast") != 0 || v("Saturation") != 0 {
      image = image.applyingFilter("CIColorControls",parameters:["inputContrast":1+v("Contrast"),"inputSaturation":1+v("Saturation")])
    }
    if v("Temperature") != 0 {
      image = image.applyingFilter("CITemperatureAndTint",parameters:["inputNeutral":CIVector(x:6500,y:0),
        "inputTargetNeutral":CIVector(x:6500-2600*v("Temperature"),y:0)])
    }
    let fade = v("Fade")*0.17, roll = v("Roll-off")*0.13
    if fade+roll > 0 {
      image = image.applyingFilter("CIToneCurve",parameters:["inputPoint0":CIVector(x:0,y:fade),
        "inputPoint1":CIVector(x:0.25,y:0.25+fade*0.35),"inputPoint2":CIVector(x:0.5,y:0.5),
        "inputPoint3":CIVector(x:0.75,y:0.75-roll*0.25),"inputPoint4":CIVector(x:1,y:1-roll)])
    }
    if v("Shadows") != 0 {
      let t = v("Shadows")*0.08
      image = image.applyingFilter("CIColorMatrix",parameters:["inputRVector":CIVector(x:1+t,y:0,z:0,w:0),
        "inputBVector":CIVector(x:0,y:0,z:1-t,w:0),"inputBiasVector":CIVector(x:-t,y:0,z:t,w:0)])
    }
    if v("Halation") > 0 {
      let red = image.clampedToExtent().applyingFilter("CIColorMatrix",parameters:[
        "inputRVector":CIVector(x:0.6,y:1.9,z:0.2,w:0),"inputGVector":CIVector(x:0,y:0,z:0,w:0),
        "inputBVector":CIVector(x:0,y:0,z:0,w:0),"inputBiasVector":CIVector(x:-1.9,y:0,z:0,w:0)])
        .applyingFilter("CIColorClamp").applyingGaussianBlur(sigma:12*scale)
      let glow = red.applyingFilter("CIScreenBlendMode",parameters:["inputBackgroundImage":image])
      image = image.applyingFilter("CIDissolveTransition",parameters:["inputTargetImage":glow,"inputTime":v("Halation")])
    }
    if v("Bloom") > 0 {
      image = image.clampedToExtent().applyingFilter("CIBloom",parameters:["inputIntensity":v("Bloom"),"inputRadius":scale*16])
    }
    image = image.cropped(to:rect)
    if v("Vignette") > 0 {
      image = image.applyingFilter("CIVignette",parameters:["inputIntensity":v("Vignette")*2,"inputRadius":1.6])
    }
    if v("Grain") > 0, let noise = CIFilter(name:"CIRandomGenerator")?.outputImage {
      let grain = noise.transformed(by:CGAffineTransform(translationX:CGFloat.random(in:0...256),y:0))
        .cropped(to:rect).applyingFilter("CIColorControls",parameters:["inputSaturation":0])
        .applyingFilter("CIOverlayBlendMode",parameters:["inputBackgroundImage":image])
      image = image.applyingFilter("CIDissolveTransition",parameters:["inputTargetImage":grain,"inputTime":v("Grain")*0.36])
    }
    return image
  }
}
