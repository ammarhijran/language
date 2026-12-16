private func testInput(_ marker: URL) {
    let app = Controller()
    let page = app.view
    let window = page.window!
    func expect(_ header: String) throws {
        let text = try String(contentsOf: marker, encoding: .utf8)
        precondition(text.components(separatedBy: "\n").first == "attempt 101 " + header, "Expected " + header)
    }

    // Capacitor's launch splash disables the web view even when the DOM is ready.
    page.isUserInteractionEnabled = false
    app.start(marker)
    app.elapsedMS = 620
    PollQueue.main.tick()
    if page.callback != nil { page.reply("ready") }
    try! expect("blocked 620")

    page.isUserInteractionEnabled = true
    page.isHidden = true
    PollQueue.main.tick()
    precondition(page.callback == nil)
    page.isHidden = false
    page.alpha = 0
    PollQueue.main.tick()
    precondition(page.callback == nil)
    page.alpha = 1
    PollQueue.main.tick()
    // The document was ready, but the app stopped accepting input before the reply.
    page.isUserInteractionEnabled = false
    page.reply("ready")
    try! expect("blocked 620")
    page.isUserInteractionEnabled = true
    PollQueue.main.tick()
    page.window = nil
    page.reply("ready")
    try! expect("window 620")

    page.window = window
    PollQueue.main.tick()
    page.isLoading = true
    page.reply("ready")
    try! expect("loading 620")

    page.isLoading = false
    PollQueue.main.tick()
    page.url = URL(string: "https://example.invalid/")
    page.reply("ready")
    try! expect("navigation 620")

    page.url = URL(string: "capacitor://localhost/index.html")
    // An attached WKWebView may still be behind an alert or in another scene.
    func interrupt(_ expected: String, _ change: (Bool) -> Void) {
        change(true)
        PollQueue.main.tick()
        precondition(page.callback == nil, "Evaluated a covered or inactive page")
        try! expect(expected + " 620")
        change(false)
        PollQueue.main.tick()
        change(true)
        page.reply("ready")
        try! expect(expected + " 620")
        precondition(PollQueue.main.scheduled != nil)
        change(false)
    }
    let scene = window.windowScene!
    interrupt("window") { window.isKeyWindow = !$0 }
    interrupt("window") { window.windowScene = $0 ? nil : scene }
    interrupt("window") { scene.activationState = $0 ? .foregroundInactive : .foregroundActive }
    interrupt("window") { scene.activationState = $0 ? .background : .foregroundActive }
    interrupt("window") { window.rootViewController = $0 ? nil : app }
    interrupt("blocked") { window.isHidden = $0 }
    interrupt("blocked") { window.alpha = $0 ? 0.01 : 1 }
    interrupt("blocked") { window.isUserInteractionEnabled = !$0 }
    interrupt("blocked") { app.presentedViewController = $0 ? Controller() : nil }
    PollQueue.main.tick()
    app.elapsedMS = 8_001
    page.reply("ready")
    try! expect("ready 8001")
    precondition(PollQueue.main.scheduled == nil)
    print("Verified that native interaction gates the Welcome marker across delayed callbacks.")
}

testInput(URL(fileURLWithPath: CommandLine.arguments[1]))

// An otherwise usable window or local route can replace the one that
// requested the DOM check before WebKit sends its reply.
private func testReplyContext(_ marker: URL) {
    let entry = "capacitor://localhost/index.html"
    var failures: [String] = []
    func check(_ name: String, expected: String, from url: String = "capacitor://localhost/#/welcome",
               reply: String = "ready", change: (Controller) -> Void) {
        let app = Controller()
        app.view.url = URL(string: url)
        app.start(marker, remaining: 1)
        PollQueue.main.tick()
        change(app)
        app.elapsedMS = 7_995
        app.view.reply(reply)
        let text = try! String(contentsOf: marker, encoding: .utf8)
        if !text.hasPrefix("attempt 101 \(expected) 7995\n") { failures.append(name) }
        precondition(PollQueue.main.scheduled == nil)
    }
    check("new key window", expected: "window") { app in
        let replacement = Window()
        replacement.rootViewController = app
        replacement.windowScene = app.view.window?.windowScene
        app.view.window = replacement
    }
    check("new scene", expected: "window") { $0.view.window?.windowScene = Scene() }
    check("different route", expected: "navigation") { $0.view.url = URL(string: "capacitor://localhost/#/welcome/goal") }
    check("different local entry", expected: "navigation") { $0.view.url = URL(string: entry + "#/welcome") }
    check("resolved first route", expected: "ready", from: entry) { $0.view.url = URL(string: entry + "#/welcome") }
    check("document lost focus", expected: "blocked", reply: "blocked") { _ in }
    precondition(failures.isEmpty, "Unexpected Welcome reply for \(failures)")
    print("Verified Welcome replies stay with the same window, scene and local route.")
}

testReplyContext(URL(fileURLWithPath: CommandLine.arguments[1]))

private func testOpeningStatus() {
    func delayed(_ change: (Page, OpeningStatus) -> Void) -> (Page, OpeningStatus, UILabel) {
        let page = OpeningWebView()
        page.isLoading = true
        let status = OpeningStatus()
        let note = UILabel()
        status.start(on: page) { note }
        precondition(!status.isVisible && PollQueue.main.delay == 3.5)
        change(page, status)
        PollQueue.main.tick()
        return (page, status, note)
    }
    func suppressed(_ change: (Page, OpeningStatus) -> Void) {
        let (_, status, _) = delayed(change)
        precondition(!status.isVisible)
    }
    suppressed { page, _ in page.title = "Verbuzo" }
    suppressed { page, _ in page.isLoading = false; page.isLoading = true }
    suppressed { page, _ in page.window = nil }
    suppressed { page, _ in page.window?.isKeyWindow = false }
    suppressed { page, _ in page.window?.windowScene?.activationState = .background }
    let (splash, pending, first) = delayed { page, _ in page.isUserInteractionEnabled = false }
    // The splash can outlast every timer. Only Capacitor may re-enable input.
    precondition(!pending.isVisible && !splash.isUserInteractionEnabled && PollQueue.main.scheduled == nil)
    splash.isUserInteractionEnabled = true
    precondition(pending.isVisible, "Late splash dismissal left the window blank")
    pending.cancel()
    precondition(first.removed)
    suppressed { _, status in status.cancel() }

    let (page, status, note) = delayed { _, _ in }
    precondition(status.isVisible && !note.removed && page.isUserInteractionEnabled)
    page.title = "Verbuzo"
    precondition(!status.isVisible && note.removed)
    let (failed, loading, second) = delayed { _, _ in }
    failed.isLoading = false
    precondition(!loading.isVisible && second.removed)
    let (_, interrupted, third) = delayed { _, _ in }
    interrupted.cancel()
    precondition(!interrupted.isVisible && third.removed)
    print("Verified slow opening, first title, interruption and early cancellation.")
}

testOpeningStatus()

private func testOpeningInteraction() {
    let page = OpeningWebView()
    // Capacitor changes input through a reference to the base view.
    let view: WKWebView = page
    let status = OpeningStatus()
    var notes: [UILabel] = []
    page.isLoading = true
    status.start(on: page) {
        let label = UILabel()
        notes.append(label)
        if notes.count == 1 { view.isUserInteractionEnabled = false }
        return label
    }
    view.isUserInteractionEnabled = false
    view.isUserInteractionEnabled = true
    precondition(notes.isEmpty, "Early dismissal shortened the opening delay")
    PollQueue.main.tick()
    precondition(!status.isVisible && notes.count == 1 && notes[0].removed)
    view.isUserInteractionEnabled = true
    precondition(status.isVisible && notes.count == 2)
    view.isUserInteractionEnabled = false
    precondition(!status.isVisible && notes[1].removed)
    view.isUserInteractionEnabled = true
    precondition(status.isVisible && notes.count == 3 && PollQueue.main.scheduled == nil)
    page.title = "Verbuzo"
    precondition(page.opening == nil && !status.isVisible && notes[2].removed)
    print("Verified splash dismissal, loss of input during reveal and callback retirement.")
}

testOpeningInteraction()

private func testOpeningResume() {
    let queue = PollQueue.main
    for finish in ["title", "stop", "disconnect", "none"] {
        let page = OpeningWebView()
        page.isLoading = true
        let status = OpeningStatus()
        var notes: [UILabel] = []
        status.start(on: page) {
            let label = UILabel()
            notes.append(label)
            return label
        }
        status.pause()
        status.resume()
        precondition(notes.isEmpty, "Resumed before the opening delay")
        status.pause()
        queue.tick()
        precondition(notes.isEmpty, "Drew while inactive")
        status.resume()
        status.resume()
        precondition(notes.count == 1 && status.isVisible)
        status.pause()
        precondition(notes[0].removed && !status.isVisible)
        switch finish {
        case "title": page.title = "Verbuzo"
        case "stop": page.isLoading = false
        case "disconnect": status.cancel()
        default: break
        }
        precondition((page.opening === status) == (finish == "none"))
        // Later navigation must not revive an earlier note.
        page.isLoading = true
        page.title = nil
        status.resume()
        precondition(notes.count == (finish == "none" ? 2 : 1))
        page.title = "Verbuzo"
        precondition(notes.allSatisfy { $0.removed } && !status.isVisible)
    }
    let page = OpeningWebView()
    page.isLoading = true
    page.isUserInteractionEnabled = false
    let status = OpeningStatus()
    status.start(on: page) { UILabel() }
    queue.tick()
    status.pause()
    status.resume()
    precondition(!status.isVisible && queue.scheduled == nil)
    status.pause()
    page.isUserInteractionEnabled = true
    precondition(!status.isVisible)
    status.resume()
    precondition(status.isVisible && queue.scheduled == nil)
    status.cancel()
    print("Verified foreground recovery across slow openings, splash waits, completion and disconnect.")
}

testOpeningResume()

private func testOpeningWindowChanges() {
    let queue = PollQueue.main
    let page = OpeningWebView()
    let window = page.window!
    let other = Window()
    let status = OpeningStatus()
    var notes: [UILabel] = []
    page.isLoading = true
    status.start(on: page) {
        let label = UILabel()
        notes.append(label)
        // A nested notification while adding a label cannot add another one.
        status.keyChanged(in: window)
        if notes.count == 2 {
            window.isKeyWindow = false
            status.keyChanged(in: window)
        }
        return label
    }
    func focus(_ key: Bool) {
        window.isKeyWindow = key
        status.keyChanged(in: window)
    }
    focus(true)
    precondition(notes.isEmpty && queue.delay == 3.5)
    focus(false)
    queue.tick()
    precondition(notes.isEmpty && queue.scheduled == nil)
    // Only this window gaining key status can reveal the delayed note.
    window.isKeyWindow = true
    status.keyChanged(in: other)
    precondition(notes.isEmpty)
    focus(true)
    focus(true)
    other.isKeyWindow = false
    status.keyChanged(in: other)
    precondition(status.isVisible && notes.count == 1 && !notes[0].removed)
    focus(false)
    precondition(!status.isVisible && notes[0].removed)
    focus(true)
    precondition(!status.isVisible && notes.count == 2 && notes[1].removed)
    status.pause()
    focus(true)
    precondition(!status.isVisible && notes.count == 2)
    status.resume()
    precondition(status.isVisible && notes.count == 3)
    focus(false)
    page.title = "Verbuzo"
    page.title = nil
    focus(true)
    precondition(!status.isVisible && notes.count == 3 && notes.allSatisfy { $0.removed })

    // Changing key windows cannot reveal a note while the splash holds input.
    let pending = OpeningStatus()
    page.isUserInteractionEnabled = false
    pending.start(on: page) { preconditionFailure("Disconnected window showed a note") }
    queue.tick()
    precondition(queue.scheduled == nil)
    pending.keyChanged(in: window)
    pending.cancel()
    page.isUserInteractionEnabled = true
    pending.keyChanged(in: window)
    pending.resume()
    precondition(!pending.isVisible && queue.scheduled == nil)
    print("Verified key window recovery, nested changes and cancellation during opening.")
}

testOpeningWindowChanges()

private func testAnimationPolls(_ marker: URL) {
    let app = Controller()
    let queue = PollQueue.main
    app.start(marker)
    precondition(queue.delay == 0.2)
    let stages = ["handoff", "heading", "language", "continue"]
    for i in 0..<12 {
        queue.tick()
        app.view.reply(stages[i % stages.count])
        precondition(queue.delay == 0.04, "Missed a short animation check")
    }
    // Stuck animations only get one burst. Keep all 250 regular checks.
    for _ in 0..<250 {
        queue.tick()
        app.view.reply("heading")
        precondition(queue.delay == 0.2, "Unbounded animation checks")
    }
    precondition(queue.scheduled == nil)

    let slow = Controller()
    slow.start(marker, remaining: 3)
    for stage in ["storage", "course", "ready"] {
        precondition(queue.delay == 0.2)
        queue.tick()
        slow.view.reply(stage)
    }
    precondition(queue.scheduled == nil)
    print("Verified bounded animation checks and the full slow-start poll budget.")
}

testAnimationPolls(URL(fileURLWithPath: CommandLine.arguments[1]))

private struct FixtureRouter: Router {
    var basePath = "before"
    func route(for path: String) -> String { basePath + ">" + path }
}

private func testAssetTiming() {
    var count = 0
    var timeline = WelcomeTimeline()
    timeline.observe(stage: "load-request", ms: 1)
    timeline.observe(stage: "navigation-policy", ms: 4)
    timeline.observe(stage: "navigation-policy", ms: 8)
    var router = WelcomeAssetRouter(FixtureRouter()) {
        count += 1
        timeline.observe(stage: "asset-request", ms: 10)
    }
    precondition(router.basePath == "before")
    router.basePath = "after"
    for path in ["/private/file.js", "/route", "/index.html/something"] {
        precondition(router.route(for: path) == "after>" + path)
    }
    precondition(count == 0)
    for path in ["", "/", "/index.html"] {
        precondition(router.route(for: path) == "after>" + path)
    }
    precondition(count == 3)
    let record = timeline.record(identity: "attempt 101", stage: "appeared", ms: 20)
    precondition(record == "attempt 101 appeared 20\nload-request 1\nnavigation-policy 4\nasset-request 10")
    print("Verified that the router forwards all requests and records only the first entry timing.")
}

testAssetTiming()

private func testPollGaps() {
    let id = "attempt 101"
    func report(_ polls: [UInt64], appeared: UInt64? = 5, start: UInt64 = 10, end: UInt64 = 100,
                ready: UInt64 = 110) -> String {
        var timeline = WelcomeTimeline()
        timeline.observe(stage: "load-request", ms: 1)
        if let appeared { _ = timeline.record(identity: id, stage: "appeared", ms: appeared) }
        timeline.observe(stage: "asset-request", ms: start)
        for (i, ms) in polls.enumerated() {
            let sample = timeline.record(identity: id, stage: "loading", ms: ms)
            // Identical states still advance the measurement without writing another file.
            precondition((sample != nil) == (i == 0))
            precondition(sample?.contains("poll-") != true)
        }
        timeline.observe(stage: "early-document", ms: end)
        return timeline.record(identity: id, stage: "ready", ms: ready)!
    }
    precondition(report([60, 80, 90]).hasSuffix("\npoll-count 3\npoll-gap 50"))
    precondition(report([20, 80, 90]).hasSuffix("\npoll-count 3\npoll-gap 60"))
    precondition(report([20, 30, 40]).hasSuffix("\npoll-count 3\npoll-gap 60"))
    precondition(report([]).hasSuffix("\npoll-count 0\npoll-gap 90"))
    // Milliseconds can coincide, even though the callbacks are ordered.
    precondition(report([10, 10], appeared: 10, end: 10).hasSuffix("\npoll-count 2\npoll-gap 0"))
    precondition(report(Array(repeating: 10, count: 300), end: 60_010, ready: 60_011)
        .hasSuffix("\npoll-count 300\npoll-gap 60000"))
    for invalid in [report([], appeared: nil), report([], appeared: 11), report([9]),
                    report([40, 30, 80]), report([101]), report([], end: 9), report([], ready: 99),
                    report(Array(repeating: 10, count: 301)), report([], end: 60_011, ready: 60_012),
                    report([], end: .max, ready: .max)] {
        precondition(!invalid.contains("poll-"))
    }

    var base = WelcomeTimeline()
    base.observe(stage: "load-request", ms: 0)
    _ = base.record(identity: id, stage: "appeared", ms: 1)
    _ = base.record(identity: id, stage: "loading", ms: 2)
    for stages in [["asset-request"], ["early-document"], ["early-document", "asset-request", "early-document"]] {
        var timeline = base
        for stage in stages { timeline.observe(stage: stage, ms: 4) }
        let ready = timeline.record(identity: id, stage: "ready", ms: 20)!
        precondition(!ready.contains("poll-"))
    }
    var late = WelcomeTimeline()
    late.observe(stage: "load-request", ms: 0)
    late.observe(stage: "asset-request", ms: 1)
    _ = late.record(identity: id, stage: "appeared", ms: 1)
    late.observe(stage: "asset-request", ms: 3)
    late.observe(stage: "early-document", ms: 4)
    precondition(!late.record(identity: id, stage: "ready", ms: 10)!.contains("poll-"))

    var timeline = base
    timeline.observe(stage: "asset-request", ms: 10)
    _ = timeline.record(identity: id, stage: "loading", ms: 12)
    timeline.observe(stage: "asset-request", ms: 17)
    _ = timeline.record(identity: id, stage: "window", ms: 18)
    timeline.observe(stage: "early-document", ms: 20, timing: WelcomePageTiming(["early-document", 4]))
    timeline.observe(stage: "web-response", ms: 22, timing: WelcomePageTiming(["web-response", 4, 1, 5, 6]))
    timeline.observe(stage: "early-document", ms: 35)
    precondition(!timeline.record(identity: id, stage: "loading", ms: 40)!.contains("poll-"))
    let ready = timeline.record(identity: id, stage: "ready", ms: 50)!
    precondition(ready.hasSuffix("\npoll-count 2\npoll-gap 6\nweb-response-start 1\nweb-response-end 5\nweb-response-clock 6\nweb-clock 4"))
    print("Verified poll count and maximum gap across the asset and document callbacks.")
}

testPollGaps()

private func testWebClock() {
    let page = Page()
    let other = Page()
    let message = WKScriptMessage(webView: page, frameInfo: .init(webView: page), body: ["early-document", 12])
    func rejected(_ change: (inout WKScriptMessage) -> Void) {
        var copy = message
        change(&copy)
        precondition(WelcomeDocumentObserver.sample(copy, from: page) == nil)
    }
    rejected { $0.webView = other }
    rejected { $0.frameInfo.webView = other }
    rejected { $0.frameInfo.isMainFrame = false }
    rejected { $0.frameInfo.request.url = URL(string: "https://example.invalid/") }
    rejected { $0.body = ["document-start", 12] }
    rejected { $0.body = ["early-document", 12, 13] }
    rejected { $0.body = "web-clock 12" }
    precondition(WelcomeDocumentObserver.sample(message, from: nil) == nil)

    func receipt(_ first: Any, followUp: [[Any]] = [], expected: String = "") {
        var timeline = WelcomeTimeline()
        timeline.observe(stage: "load-request", ms: 1)
        var sample = message
        sample.body = first
        let (stage, timing) = WelcomeDocumentObserver.sample(sample, from: page)!
        timeline.observe(stage: stage, ms: 12, timing: timing)
        for body in followUp {
            sample.body = body
            let (later, response) = WelcomeDocumentObserver.sample(sample, from: page)!
            timeline.observe(stage: later, ms: 13, timing: response)
        }
        let history = "\nload-request 1\nearly-document 12"
        let interim = timeline.record(identity: "attempt 101", stage: "appeared", ms: 14)
        precondition(interim == "attempt 101 appeared 14" + history)
        // A later clock must never replace the first one or fill in a missing value.
        timeline.observe(stage: "early-document", ms: 15, timing: WelcomePageTiming(["early-document", 99]))
        let ready = timeline.record(identity: "attempt 101", stage: "ready", ms: 8_001)
        precondition(ready == "attempt 101 ready 8001" + history + "\nappeared 14" + expected)
    }
    receipt("early-document")
    for raw in [0, 1, 12, 60_000] {
        receipt(["early-document", Double(raw)] as [Any], expected: "\nweb-clock \(raw)")
    }
    let invalid: [Any] = [false, true, NSNull(), "3", -1, 1.5, 60_001, Double.infinity, Double.nan]
    for raw in invalid { receipt(["early-document", raw] as [Any]) }
    rejected { $0.body = ["early-document", 12, 3, 4, 5] }
    rejected { $0.body = ["web-response", 12, 3, 4] }
    rejected { $0.body = ["web-response", 12, 3, 4, 20]; $0.frameInfo.isMainFrame = false }
    rejected { $0.body = ["web-response", 12, 3, 4, 20]; $0.frameInfo.webView = other }
    let early: [Any] = ["early-document", 12]
    let full: [Any] = ["web-response", 12, 2, 16, 20]
    let partial: [Any] = ["web-response", 12, 0, 19, 21]
    receipt(early, followUp: [full, partial],
            expected: "\nweb-response-start 2\nweb-response-end 16\nweb-response-clock 20\nweb-clock 12")
    receipt(early, followUp: [partial], expected: "\nweb-response-end 19\nweb-response-clock 21\nweb-clock 12")
    receipt(early, followUp: [["web-response", 12, 1, 0, 12]],
            expected: "\nweb-response-start 1\nweb-response-clock 12\nweb-clock 12")
    receipt("early-document", followUp: [full])
    receipt(early, followUp: [early, full], expected: "\nweb-clock 12")
    receipt(early, followUp: [["web-response", 13, 1, 2, 14]], expected: "\nweb-clock 12")
    receipt(["early-document", 60000] as [Any], followUp: [["web-response", 60000, 60000, 60000, 60000]],
            expected: "\nweb-response-start 60000\nweb-response-end 60000\nweb-response-clock 60000\nweb-clock 60000")
    for raw in invalid {
        for index in 1...4 {
            var values = full
            values[index] = raw
            rejected { $0.body = values }
        }
    }
    for (start, end, sampled) in [(0, 0, 12), (3, 2, 12), (13, 0, 12), (4, 13, 12), (1, 2, 11)] {
        rejected { $0.body = ["web-response", 12, start, end, sampled] }
    }
    var absent = WelcomeTimeline()
    absent.observe(stage: "load-request", ms: 1, timing: WelcomePageTiming(["early-document", 3]))
    let ready = absent.record(identity: "attempt 101", stage: "ready", ms: 20)
    precondition(ready == "attempt 101 ready 20\nload-request 1")
    print("Verified isolated renderer samples, bounded numeric values and final-only clock reporting.")
}

testWebClock()

// A splash can close or a first page can load between two ordinary polls.
// Near the deadline, try again before 8 s without guessing when it opened.
private func testDeadlinePolls(_ marker: URL) {
    let queue = PollQueue.main
    for stage in ["loading", "blocked", "intro", "navigation"] {
        for reply: UInt64 in [7_910, 8_000, 8_001] {
            let app = Controller()
            app.start(marker)
            app.elapsedMS = 7_850
            app.view.isLoading = stage == "loading"
            app.view.isUserInteractionEnabled = stage != "blocked"
            queue.tick()
            if stage == "intro" { app.view.reply(stage) }
            if stage == "navigation" {
                // A discarded reply before the deadline cannot backdate the retry.
                let welcome = app.view.url
                app.view.url = URL(string: "capacitor://localhost/#/welcome/goal")
                app.view.reply("ready")
                app.view.url = welcome
            }
            precondition(app.view.callback == nil)
            precondition(queue.delay == 0.04, "Next poll would miss the deadline from " + stage)
            app.view.isLoading = false
            app.view.isUserInteractionEnabled = true
            app.elapsedMS = 7_890
            queue.tick()
            app.elapsedMS = reply
            app.view.reply("ready")
            let text = try! String(contentsOf: marker, encoding: .utf8)
            precondition(text.hasPrefix("attempt 101 ready \(reply)\n"))
            precondition(queue.scheduled == nil)
        }
    }
    // No extra polling after the deadline. Retain the regular diagnostics.
    let late = Controller()
    late.elapsedMS = 7_600
    late.view.isLoading = true
    late.start(marker, remaining: 2)
    for _ in 1...10 {
        precondition(queue.delay == 0.04)
        late.elapsedMS += 40
        queue.tick()
    }
    for _ in 0..<2 {
        precondition(queue.delay == 0.2)
        late.elapsedMS += 200
        queue.tick()
    }
    precondition(queue.scheduled == nil)
    print("Verified near-deadline sampling and exact reply times across launch states.")
}

testDeadlinePolls(URL(fileURLWithPath: CommandLine.arguments[1]))
