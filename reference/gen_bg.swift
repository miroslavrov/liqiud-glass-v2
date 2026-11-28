import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import CoreText

func save(_ ctx: CGContext, _ path: String) {
  let img = ctx.makeImage()!
  let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, img, nil); CGImageDestinationFinalize(dest)
}
let W = 1206, H = 2622 // iPhone 17/18 Pro @3x
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
func ctx() -> CGContext { let c = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!; c.translateBy(x: 0, y: CGFloat(H)); c.scaleBy(x: 1, y: -1); return c }
func rgb(_ h: UInt32) -> CGColor { CGColor(srgbRed: CGFloat((h>>16)&255)/255, green: CGFloat((h>>8)&255)/255, blue: CGFloat(h&255)/255, alpha: 1) }

// 1: stripes + grid + text  (test pattern)
do {
  let c = ctx()
  let cols: [UInt32] = [0xFF3B30,0xFF9500,0xFFCC00,0x34C759,0x00C7BE,0x30B0C7,0x007AFF,0x5856D6,0xAF52DE,0xFF2D55]
  let band = 120
  for i in 0..<(H/band+1) { c.setFillColor(rgb(cols[i % cols.count])); c.fill(CGRect(x: 0, y: i*band, width: W, height: band)) }
  c.setStrokeColor(CGColor(gray: 1, alpha: 0.9)); c.setLineWidth(3)
  var x = 0; while x <= W { c.move(to: CGPoint(x: x, y: 0)); c.addLine(to: CGPoint(x: x, y: H)); x += 60 }
  c.strokePath()
  c.setStrokeColor(CGColor(gray: 0, alpha: 0.85)); c.setLineWidth(6)
  var y = 30; while y <= H { c.move(to: CGPoint(x: 0, y: y)); c.addLine(to: CGPoint(x: W, y: y + 200)); y += 90 }
  c.strokePath()
  // text
  let font = CTFontCreateWithName("Helvetica-Bold" as CFString, 64, nil)
  for row in 0..<(H/180) {
    let s = NSAttributedString(string: "LIQUID GLASS 0123456789", attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font, NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: row % 2 == 0 ? 0 : 1, alpha: 1)])
    let line = CTLineCreateWithAttributedString(s)
    c.saveGState(); c.textMatrix = .identity; c.translateBy(x: 30, y: CGFloat(row*180 + 100)); c.scaleBy(x: 1, y: -1)
    c.textPosition = .zero; CTLineDraw(line, c); c.restoreGState()
  }
  save(c, "backgrounds/pattern.png")
}
// 2: soft blobs (wallpaper-ish)
do {
  let c = ctx()
  c.setFillColor(rgb(0x0B1020)); c.fill(CGRect(x: 0, y: 0, width: W, height: H))
  let blobs: [(Double, Double, Double, UInt32)] = [(0.2,0.15,700,0xFF2D55),(0.85,0.3,800,0x5856D6),(0.3,0.55,750,0x00C7BE),(0.8,0.75,700,0xFF9500),(0.25,0.92,600,0x34C759)]
  for (bx, by, r, col) in blobs {
    let g = CGGradient(colorsSpace: cs, colors: [rgb(col), rgb(col).copy(alpha: 0)!] as CFArray, locations: [0, 1])!
    let p = CGPoint(x: bx*Double(W), y: by*Double(H))
    c.drawRadialGradient(g, startCenter: p, startRadius: 0, endCenter: p, endRadius: r, options: [])
  }
  save(c, "backgrounds/blobs.png")
}
// 3: light checker (light-mode test)
do {
  let c = ctx()
  c.setFillColor(rgb(0xF2F2F7)); c.fill(CGRect(x: 0, y: 0, width: W, height: H))
  let s = 90
  for j in 0..<(H/s+1) { for i in 0..<(W/s+1) where (i+j)%2==0 { c.setFillColor(rgb([0x007AFF,0xFF3B30,0x34C759,0xFFCC00][(i/2+j/2)%4])); c.fill(CGRect(x: i*s, y: j*s, width: s, height: s)) } }
  save(c, "backgrounds/checker.png")
}
print("ok")
