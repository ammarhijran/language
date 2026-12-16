private func testInput(_ marker: URL) {
    let app = Controller()
    let page = app.view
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

    page.window = 1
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
    PollQueue.main.tick()
    app.elapsedMS = 8_001
    page.reply("ready")
    try! expect("ready 8001")
    precondition(PollQueue.main.scheduled == nil)
    print("Verified that native interaction gates the Welcome marker across delayed callbacks.")
}

testInput(URL(fileURLWithPath: CommandLine.arguments[1]))

private struct FixtureRouter: Router {
    var basePath = "before"
    func route(for path: String) -> String { basePath + ">" + path }
}

private func testAssetTiming() {
    var count = 0
    var timeline = WelcomeTimeline()
    timeline.observe(stage: "load-request", ms: 1)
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
    precondition(record == "attempt 101 appeared 20\nload-request 1\nasset-request 10")
    print("Verified that the router forwards all requests and records only the first entry timing.")
}

testAssetTiming()
