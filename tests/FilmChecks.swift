// Run with Film.swift and Grade.swift on an Apple host. Read back only the
// synthetic test patches. The camera graph itself never reads back pixels.
let camera = Grade(device:MTLCreateSystemDefaultDevice())
let bounds = CGRect(x:0,y:0,width:256,height:256)

func flat(_ value: CGFloat, _ rect: CGRect = bounds) -> CIImage {
  CIImage(color:CIColor(red:value,green:value,blue:value,alpha:1)).cropped(to:rect)
}

func pixels(_ image: CIImage, _ rect: CGRect) -> [Float] {
  let row = Int(rect.width) * 4
  var data = [Float](repeating:0,count:row * Int(rect.height))
  data.withUnsafeMutableBytes { bytes in
    camera.context.render(image,toBitmap:bytes.baseAddress!,rowBytes:row*4,
      bounds:rect,format:.RGBAf,colorSpace:Grade.space)
  }
  precondition(data.allSatisfy { $0.isFinite })
  return data
}

func sample(_ image: CIImage, _ x: CGFloat, _ y: CGFloat) -> [Float] {
  pixels(image,CGRect(x:x,y:y,width:1,height:1))
}

let baseline = flat(0.5)
let disabled = Film(["Fade":0,"Vignette":0,"Halation":0,"Bloom":0,"Grain":0])
precondition(disabled.isEmpty && disabled.apply(baseline,previewScale:1) === baseline)
let fade = Film(["Fade":1])
for code in [0.0,0.25,0.5,0.75,1.0] {
  let input = CGFloat(code)
  let expected = code + 0.08 * pow(1-code,3)
  let actual = sample(fade.apply(flat(input),previewScale:1),128,128)
  precondition(abs(actual[0]-Float(expected)) < 0.003)
}

let optics = Film(["Bloom":1,"Halation":1])
let soft = optics.apply(baseline,previewScale:1)
precondition(abs(sample(soft,128,128)[0]-0.5) < 0.003)
let white = optics.apply(flat(1),previewScale:1)
precondition(abs(sample(white,128,128)[0]-1) < 0.003)

func edge(_ settings: [String:Double], _ size: CGFloat, _ scale: CGFloat) -> [Float] {
  let rect = CGRect(x:0,y:0,width:size,height:size)
  let sign = flat(1,CGRect(x:size/2,y:0,width:size/2,height:size))
  let input = sign.composited(over:flat(0,rect))
  let output = Film(settings).apply(input,previewScale:scale)
  precondition(output.extent == rect)
  let near = sample(output,size/2-size/108,size/2)
  let far = sample(output,size/2-size/12,size/2)
  precondition(near[0] > 0.01 && far[0] < 0.003)
  precondition(abs(sample(output,size*0.75,size/2)[0]-1) < 0.003)
  return near
}

let halo = edge(["Halation":1],540,0.5)
precondition(halo[0] > halo[1] && halo[1] > halo[2])
let glow = edge(["Bloom":1],540,0.5)
precondition(abs(glow[0]-glow[2]) < 0.003)
let full = edge(["Bloom":1,"Halation":1],1080,1)
let preview = edge(["Bloom":1,"Halation":1],540,0.5)
precondition(full[0] > glow[0] && abs(full[0]-preview[0]) < 0.035)

let lens = Film(["Vignette":1])
for rect in [CGRect(x:10,y:20,width:640,height:360),CGRect(x:10,y:20,width:360,height:640)] {
  let result = lens.apply(flat(0.5,rect),previewScale:1)
  precondition(result.extent == rect)
  let center = sample(result,rect.midX,rect.midY)[0]
  let edgeValue = sample(result,rect.minX,rect.midY)[0]
  let corner = sample(result,rect.minX,rect.minY)[0]
  precondition(abs(center-0.5) < 0.003 && center > edgeValue && edgeValue > corner && corner > 0.2)
}

var grain = Film(["Grain":1])
grain.shareGrainPhase()
func grainSamples(_ level: CGFloat) -> [Float] {
  let result = grain.apply(flat(level),previewScale:1)
  let data = pixels(result,bounds)
  return stride(from:0,to:data.count,by:4).map { i in
    precondition(abs(data[i]-data[i+2]) < 0.003 && data[i+3] == 1)
    return data[i]-Float(level)
  }
}
func energy(_ values: [Float]) -> Float {
  values.reduce(0) { $0 + $1*$1 } / Float(values.count)
}
let mid = grainSamples(0.5)
precondition(mid == grainSamples(0.5))
precondition(abs(mid.reduce(0,+) / Float(mid.count)) < 0.005)
precondition(energy(mid) > 0.00001)
precondition(energy(grainSamples(0.1)) < energy(mid) && energy(grainSamples(0.9)) < energy(mid))
grain.shareGrainPhase()
precondition(grainSamples(0.5) != mid)
