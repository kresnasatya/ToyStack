import CoreGraphics
import Testing

@testable import Engine

@Suite(.serialized)
@MainActor
struct HitTestPendingLayoutTests {
    private static let baseRules: String = """
        html { width: 600px; }
        body { display: block; }
        div { display: block; }
        #box { width: 400px; height: 40px; }
        """

    @Test func boxAwaitingRelayoutIsHitAtItsPaintedSize() throws {
        let page: LayoutTestPage = LayoutTestPage(
            html: #"<div id="box"></div>"#,
            rules: Self.baseRules
        )
        let element: ElementRef = try #require(page.firstElement(id: "box"))
        let box: LayoutID = try #require(element.ref.layoutID)
        let painted: Rect = page.tree.selfRect(box)

        page.withTree({ (tree: inout LayoutTree) in
            tree.noteStyleChange(element.id, .width)
            tree.consumeStyleChanges(for: element.id)
        })
        try #require(page.tree.isDirty(.width, at: box))

        let hit: LayoutHit? = page.tree.hitTest(
            page.tree.rootID,
            x: painted.right - 4,
            y: painted.top + 4
        )
        #expect(hit?.dom == element.id)
    }

    @Test func linkInsideBoxAwaitingRelayoutStillResolves() throws {
        let page: LayoutTestPage = LayoutTestPage(
            html: #"<div id="box"><a href="/next">next page</a></div>"#,
            rules: Self.baseRules
        )
        let element: ElementRef = try #require(page.firstElement(id: "box"))
        let box: LayoutID = try #require(element.ref.layoutID)
        let point: CGPoint = page.textPoint("next", offset: 1)

        page.withTree({ (tree: inout LayoutTree) in
            tree.noteStyleChange(element.id, .width)
            tree.consumeStyleChanges(for: element.id)
        })
        try #require(page.tree.isDirty(.width, at: box))

        #expect(page.tree.linkHref(page.tree.rootID, x: point.x, y: point.y) == "/next")
    }
}
