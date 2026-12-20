// Run with swift scripts/icon.swift, then iconutil -c icns build/Piano.iconset -o Piano.icns
import AppKit
let dir = URL(fileURLWithPath:"build/Piano.iconset")
try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
for side in [16,32,128,256,512] {
 for factor in 1...2 {
  let size = side * factor
  let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rep)
  let transform = NSAffineTransform()
  transform.scale(by:CGFloat(size)/1024)
  transform.concat()
  let forest = NSColor(srgbRed:0.09,green:0.24,blue:0.20,alpha:1)
  let paper = NSColor(srgbRed:1,green:0.95,blue:0.82,alpha:1)
  let tile = NSBezierPath(roundedRect:NSRect(x:96,y:96,width:832,height:832),xRadius:187,yRadius:187)
  NSGradient(starting:forest,ending:NSColor(srgbRed:0.21,green:0.42,blue:0.36,alpha:1))!.draw(in:tile,angle:90)
  NSColor(srgbRed:0.94,green:0.53,blue:0.32,alpha:1).setFill()
  NSBezierPath(ovalIn:NSRect(x:570,y:620,width:161,height:161)).fill()
  paper.setFill()
  for i in 0...4 {
   let h = [444,504,380,304,342][i]
   NSBezierPath(roundedRect:NSRect(x:215+i*121,y:240,width:110,height:h),xRadius:19,yRadius:19).fill()
  }
  forest.setFill()
  for i in [0,1,3] {
   NSBezierPath(roundedRect:NSRect(x:293+i*121,y:399,width:75,height:220),xRadius:10,yRadius:10).fill()
  }
  NSGraphicsContext.current = nil
  let name = "icon_\(side)x\(side)" + (factor == 2 ? "@2x" : "") + ".png"
  try rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(name))
 }
}
