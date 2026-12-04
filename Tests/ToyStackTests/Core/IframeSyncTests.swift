import CoreGraphics
import Foundation
import Testing

@testable import Engine

@Suite(.serialized)
@MainActor
struct IframeSyncTests {

    // MARK: - Cost

    @Test func appendingNodeExaminesOnlyIframes() async throws {
        let paragraphs: String = String(repeating: "<p>text</p>", count: 50)
        try await withPage("""
            <html><body><div id="box"></div>\(paragraphs)<iframe id="f" src="/child.html"></iframe></body></html>
            """) { tab in
            profiler.reset()
            tab.rootFrame.js.run(
                script: "append",
                code: "document.getElementById('box').appendChild(document.createElement('p'));"
            )
            #expect((profiler.snapshot()["iframes.examined"]?.count ?? 0) == 1)
        }
    }

    // MARK: - Loading

    @Test func parsedIframeLoads() async throws {
        try await withPage("""
            <html><body><iframe id="f" src="/child.html"></iframe></body></html>
            """) { tab in
            #expect(element("f", in: tab)?.frame != nil)
        }
    }

    @Test func scriptInsertedIframeLoads() async throws {
        try await withPage(#"<html><body><div id="box"></div></body></html>"#) { tab in
            tab.rootFrame.js.run(script: "insert", code: """
                var f = document.createElement('iframe');
                f.setAttribute('id', 'f');
                f.setAttribute('src', '/child.html');
                document.getElementById('box').appendChild(f);
                """)
            #expect(element("f", in: tab)?.frame != nil)
        }
    }

    @Test func iframeInDetachedSubtreeLoadsOnceConnected() async throws {
        try await withPage(#"<html><body><div id="box"></div></body></html>"#) { tab in
            tab.rootFrame.js.run(script: "build", code: """
                window.holder = document.createElement('div');
                var f = document.createElement('iframe');
                f.setAttribute('id', 'f');
                f.setAttribute('src', '/child.html');
                holder.appendChild(f);
                """)
            let iframe: ElementRef = try #require(element("f", in: tab))
            #expect(iframe.frame == nil)

            tab.rootFrame.js.run(script: "connect", code: "document.getElementById('box').appendChild(holder);")
            #expect(iframe.frame != nil)
        }
    }

    @Test func innerHTMLIframeLoads() async throws {
        try await withPage(#"<html><body><div id="box"></div></body></html>"#) { tab in
            tab.rootFrame.js.run(
                script: "innerHTML",
                code: #"document.getElementById('box').innerHTML = '<iframe id="f" src="/child.html"></iframe>';"#
            )
            #expect(element("f", in: tab)?.frame != nil)
        }
    }

    @Test func iframesLoadInTreeOrder() async throws {
        try await withPage(#"<html><body><div id="box"></div></body></html>"#) { tab in
            tab.rootFrame.js.run(script: "reorder", code: """
                var a = document.createElement('iframe');
                a.setAttribute('id', 'a');
                a.setAttribute('src', '/child.html');
                var b = document.createElement('iframe');
                b.setAttribute('id', 'b');
                b.setAttribute('src', '/child.html');
                document.getElementById('box').replaceChildren(b, a);
                """)
            let a: Frame = try #require(element("a", in: tab)?.frame)
            let b: Frame = try #require(element("b", in: tab)?.frame)
            #expect(b.links.id.raw < a.links.id.raw)
        }
    }

    // MARK: - Unloading

    @Test func removedIframeUnloads() async throws {
        try await withPage("""
            <html><body><div id="holder"><iframe id="f" src="/child.html"></iframe></div></body></html>
            """) { tab in
            let iframe: ElementRef = try #require(element("f", in: tab))
            let child: FrameID = try #require(iframe.frame?.links.id)

            tab.rootFrame.js.run(script: "remove", code: """
                var holder = document.getElementById('holder');
                holder.parentNode.removeChild(holder);
                """)
            #expect(iframe.frame == nil)
            #expect(tab.frame(child) == nil)
        }
    }

    @Test func iframeWithoutSourceUnloads() async throws {
        try await withPage("""
            <html><body><iframe id="f" src="/child.html"></iframe><div id="box"></div></body></html>
            """) { tab in
            let iframe: ElementRef = try #require(element("f", in: tab))
            let child: FrameID = try #require(iframe.frame?.links.id)

            iframe.attributes = ["id": "f"]
            tab.rootFrame.js.run(
                script: "append",
                code: "document.getElementById('box').appendChild(document.createElement('p'));"
            )
            #expect(iframe.frame == nil)
            #expect(tab.frame(child) == nil)
        }
    }

    // MARK: - Helpers

    private func withPage(_ html: String, _ body: (BrowserTab) throws -> Void) async throws {
        let host: String = "iframe-sync-\(UUID().uuidString.lowercased()).example"
        try await PageSourceOverride.with({ (scheme: String, path: String) in
            switch path {
            case "/": return (200, ["content-type": "text/html"], html)
            case "/child.html": return (200, ["content-type": "text/html"], "<p>child</p>")
            default: return nil
            }
        }) {
            let browser: Browser = Browser()
            browser.usesAsyncLayout = false
            browser.resize(to: CGSize(width: 800, height: 600))
            browser.newTab(WebURL("https://\(host)/"))
            browser.pauseAnimationTimer()
            let tab: BrowserTab = try #require(browser.activeTab)
            let deadline: Date = Date().addingTimeInterval(10)
            while !tab.isLoaded, Date() < deadline {
                try? await Task.sleep(nanoseconds: 2_000_000)
            }
            try #require(tab.isLoaded)
            try body(tab)
        }
    }

    private func element(_ id: String, in tab: BrowserTab) -> ElementRef? {
        let dom: DOMTree = tab.rootFrame.dom
        var found: ElementRef? = nil
        dom.forEachNode({ node in
            if found == nil, dom.attribute("id", of: node) == id {
                found = dom.ref(node).element
            }
        })
        return found
    }
}
