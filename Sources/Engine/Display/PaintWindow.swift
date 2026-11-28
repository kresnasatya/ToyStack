import CoreGraphics

// MARK: - PaintWindow

struct PaintWindow: Equatable, Sendable {
    let top: CGFloat
    let bottom: CGFloat

    static let full: PaintWindow = PaintWindow(
        top: -.infinity,
        bottom: .infinity
    )

    func intersects(_ rect: Rect) -> Bool {
        return rect.bottom >= top && rect.top <= bottom
    }

    func intersects(_ ink: InkExtent) -> Bool {
        return ink.bottom >= top && ink.top <= bottom
    }

    func scrolled(by offset: CGFloat) -> PaintWindow {
        return PaintWindow(top: top + offset, bottom: bottom + offset)
    }

    // CSS Overflow 3 §2.3: the scrollport coincides with the padding box. ToyStack builds and
    // paints only the children of a scroll container that meet its scrolled padding box.
    static func scrollport(_ paddingBox: Rect, offset: CGFloat) -> PaintWindow {
        return PaintWindow(top: paddingBox.top + offset, bottom: paddingBox.bottom + offset)
    }
}
