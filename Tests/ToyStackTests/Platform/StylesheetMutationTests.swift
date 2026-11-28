import Testing

@testable import Engine

@Suite(.serialized)
@MainActor
struct StylesheetMutationTests {
    private static let rules: String = """
        body { display: block; }
        div, p { display: block; }
        """

    @Test func appendingAPlainRowLeavesUnrelatedStylesClean() throws {
        let page: LayoutTestPage = Self.makePage(
            html: #"<div id="log"></div><p id="other">other</p>"#
        )
        let other: ElementRef = try #require(page.firstElement(id: "other"))
        try #require(!other.style.isDirty)

        page.frame.js.run(
            script: "appendRow",
            code: """
                var row = document.createElement('div');
                row.innerHTML = 'row';
                document.getElementById('log').appendChild(row);
            """
        )

        #expect(!other.style.isDirty, "a plain row restyled the whole document")
    }

    @Test func appendedStyleElementAppliesItsRules() throws {
        let page: LayoutTestPage = Self.makePage(
            html: #"<div id="log"></div><p id="other">other</p>"#
        )
        let other: ElementRef = try #require(page.firstElement(id: "other"))

        page.frame.js.run(
            script: "appendStyle",
            code: """
                var sheet = document.createElement('style');
                sheet.innerHTML = '#other { color: red; }';
                document.getElementById('log').appendChild(sheet);
            """
        )
        page.frame.render()

        #expect(other.style.computed.text.color == BrowserColor(cssName: "red"))
    }

    @Test func rewritingAStyleElementReplacesItsRules() throws {
        let page: LayoutTestPage = Self.makePage(
            html: #"<style id="sheet"></style><p id="other">other</p>"#
        )
        let other: ElementRef = try #require(page.firstElement(id: "other"))
        page.frame.js.run(script: "load", code: "document.getElementById('sheet').innerHTML = '#other { color: red; }';")
        page.frame.render()
        try #require(other.style.computed.text.color == BrowserColor(cssName: "red"))

        page.frame.js.run(
            script: "rewriteStyle",
            code: "document.getElementById('sheet').innerHTML = '#other { color: green; }';"
        )
        page.frame.render()

        #expect(other.style.computed.text.color == BrowserColor(cssName: "green"))
    }

    @Test func removedStyleElementDropsItsRules() throws {
        let page: LayoutTestPage = Self.makePage(
            html: #"<div id="holder"><style id="sheet"></style></div><p id="other">other</p>"#
        )
        let other: ElementRef = try #require(page.firstElement(id: "other"))
        page.frame.js.run(script: "load", code: "document.getElementById('sheet').innerHTML = '#other { color: red; }';")
        page.frame.render()
        try #require(other.style.computed.text.color == BrowserColor(cssName: "red"))

        page.frame.js.run(
            script: "removeStyle",
            code: """
                var holder = document.getElementById('holder');
                holder.removeChild(document.getElementById('sheet'));
            """
        )
        page.frame.render()

        #expect(other.style.computed.text.color != BrowserColor(cssName: "red"))
    }

    // MARK: - Helpers

    private static func makePage(html: String) -> LayoutTestPage {
        let page: LayoutTestPage = LayoutTestPage(html: html, rules: rules)
        page.frame.setJSRuntime(JSRuntime(frame: page.frame))
        return page
    }
}
