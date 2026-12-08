import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

// Reproducible geometric mark. iOS applies the icon's outer corner mask.
let destination = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: true)
func color(_ hex: UInt32) -> CGColor {
    CGColor(red: CGFloat((hex >> 16) & 255) / 255,
            green: CGFloat((hex >> 8) & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: 1)
}
for (name, background, foreground) in [
    ("AppIcon.png", UInt32(0x522F1C), UInt32(0xF5EFE8)),
    ("AppIcon-dark.png", UInt32(0x2E1D14), UInt32(0xE3C6A8)),
    ("AppIcon-tinted.png", UInt32(0x202020), UInt32(0xF5F5F5))
] {
    guard let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
        bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { fatalError("Cannot render icon") }
    context.setFillColor(color(background))
    context.fill(CGRect(x: 0, y: 0, width: 1024, height: 1024))
    context.setFillColor(color(foreground))
    for rect in [CGRect(x: 272, y: 666, width: 480, height: 110), CGRect(x: 457, y: 248, width: 110, height: 480)] {
        context.addPath(CGPath(roundedRect: rect, cornerWidth: 28, cornerHeight: 28, transform: nil))
        context.fillPath()
    }
    guard let image = context.makeImage(),
        let output = CGImageDestinationCreateWithURL(destination.appendingPathComponent(name) as CFURL, UTType.png.identifier as CFString, 1, nil)
        else { fatalError("Cannot encode icon") }
    CGImageDestinationAddImage(output, image, nil)
    guard CGImageDestinationFinalize(output) else { fatalError("Cannot save icon") }
}

// PNG resources also support projects using CFBundleIconFiles rather than an asset compiler setting.
if CommandLine.arguments.count > 2 {
    let resources = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
    guard let source = CGImageSourceCreateWithURL(destination.appendingPathComponent("AppIcon.png") as CFURL, nil),
          let original = CGImageSourceCreateImageAtIndex(source, 0, nil) else { fatalError("Missing icon source") }
    for (name, size) in [("TermifyIcon60@2x.png", 120), ("TermifyIcon60@3x.png", 180),
                         ("TermifyIcon76.png", 76), ("TermifyIcon76@2x.png", 152), ("TermifyIcon83.5@2x.png", 167)] {
        guard let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
            else { fatalError("Cannot resize icon") }
        context.interpolationQuality = .high
        context.draw(original, in: CGRect(x: 0, y: 0, width: size, height: size))
        guard let image = context.makeImage(),
              let output = CGImageDestinationCreateWithURL(resources.appendingPathComponent(name) as CFURL, UTType.png.identifier as CFString, 1, nil)
              else { fatalError("Cannot save resized icon") }
        CGImageDestinationAddImage(output, image, nil)
        guard CGImageDestinationFinalize(output) else { fatalError("Cannot finalize resized icon") }
    }
}
