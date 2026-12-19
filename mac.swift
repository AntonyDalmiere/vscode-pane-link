// Local Swift helper for VS Code on macOS. Run on the main thread for AppKit.
import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

struct Failure: Error {
    let message: String
    init(_ text: String) { message = text }
}
let env = ProcessInfo.processInfo.environment
let marker: Int64 = 0x50414e454c
var pid: pid_t = 0
var editor: AXUIElement?
var selectedWindow: AXUIElement?
var docs = [(AXUIElement,CGRect)]()
var panes = [(AXUIElement,CGRect)]()
func valid() -> Bool {
    return panes.count == 2 && panes.allSatisfy { rect($0.0) == $0.1 }
}
func paneAt(_ p: CGPoint) -> Int? { return panes.firstIndex { $0.1.contains(p) } }
var bars = [AXUIElement?]()
var tap: CFMachPort?


func attr(_ el: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el,key as CFString,&value) == .success else { return nil }
    return value
}
func node(_ el: AXUIElement, _ key: String) -> AXUIElement? {
    guard let v = attr(el,key), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
    return (v as! AXUIElement)
}
func rect(_ el: AXUIElement) -> CGRect? {
    guard let pos = attr(el,"AXPosition"), let size = attr(el,"AXSize"),
          CFGetTypeID(pos) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID() else { return nil }
    var origin = CGPoint.zero
    var bounds = CGSize.zero
    guard AXValueGetValue(pos as! AXValue,.cgPoint,&origin),
          AXValueGetValue(size as! AXValue,.cgSize,&bounds) else { return nil }
    return CGRect(origin: origin,size: bounds)
}
func activeFrame() -> CGRect? {
    guard let app = editor, let window = selectedWindow,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          let focused = node(app,"AXFocusedWindow"), CFEqual(window,focused) else { return nil }
    return rect(window)
}
func hit(_ p: CGPoint) -> AXUIElement? {
    var el: AXUIElement?
    guard let app = editor, AXUIElementCopyElementAtPosition(app,Float(p.x),Float(p.y),&el) == .success else { return nil }
    return el
}
func findBar(_ point: CGPoint) -> AXUIElement? {
    var cur = hit(point)
    for _ in 0..<48 {
        guard let el = cur else { break }
        if let bar = node(el,"AXVerticalScrollBar") {
            var writable = DarwinBoolean(false)
            if AXUIElementIsAttributeSettable(bar,"AXValue" as CFString,&writable) == .success,
               writable.boolValue, attr(bar,"AXValue") is NSNumber { return bar }
        }
        if let window = selectedWindow, CFEqual(window,el) { break }
        cur = node(el,"AXParent")
    }
    return nil
}
func readBar(_ index: Int) throws -> Double {
    guard let bar = bars[index], let value = attr(bar,"AXValue") as? NSNumber,
          (0.0...1.0).contains(value.doubleValue) else { throw Failure("Scrollbar unavailable.") }
    return value.doubleValue * 100
}
func writeBar(_ index: Int,_ percent: Double) throws {
    guard let bar = bars[index], (0.0...100.0).contains(percent), activeFrame() != nil,
          AXUIElementSetAttributeValue(bar,"AXValue" as CFString,NSNumber(value:percent/100)) == .success
    else { throw Failure("The viewer refused the new scroll position.") }
}
func readPair() throws -> String {
    var hover = -1
    if let point = CGEvent(source:nil)?.location { hover = paneAt(point) ?? -1 }
    let a = try readBar(0), b = try readBar(1)
    return "read \(a) \(b) \(hover)"
}
func send(_ target: Int,_ amount: Int32, _ frame: CGRect) {
    let p = CGPoint(x:panes[target].1.midX,y:panes[target].1.midY)
    guard frame.contains(p), amount != 0,
          let event = CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:1,
                              wheel1:amount,wheel2:0,wheel3:0) else { return }
    event.flags = []
    event.location = p
    event.setIntegerValueField(.eventSourceUserData,value:marker)
    event.postToPid(pid)
}
func mirror(_ event: CGEvent) {
    guard event.getIntegerValueField(.eventSourceUserData) != marker,
          event.flags.intersection([.maskCommand,.maskControl,.maskAlternate,.maskShift]).isEmpty,
          let frame = activeFrame(), frame.contains(event.location) else { return }
    guard let source = paneAt(event.location), valid() else { return }
    var delta = event.getIntegerValueField(.scrollWheelEventPointDeltaAxis1)
    if delta == 0 { delta = 32 * event.getIntegerValueField(.scrollWheelEventDeltaAxis1) }
    send(1-source,Int32(clamping:delta),frame)
}
func startListening() -> Bool {
    let callback: CGEventTapCallBack = { _, type, event, _ in
        if type == .scrollWheel { mirror(event) }
        if type == .tapDisabledByTimeout, let t = tap { CGEvent.tapEnable(tap:t,enable:true) }
        return Unmanaged.passUnretained(event)
    }
    guard let t = CGEvent.tapCreateForPid(pid:pid,place:.tailAppendEventTap,options:.listenOnly,
            eventsOfInterest:CGEventMask(1)<<CGEventType.scrollWheel.rawValue,callback:callback,userInfo:nil),
          let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault,t,0) else { return false }
    tap = t
    CFRunLoopAddSource(CFRunLoopGetMain(),source,.commonModes)
    CGEvent.tapEnable(tap:t,enable:true)
    return true
}
func detect() throws -> String {
    guard AXIsProcessTrusted() else {
        throw Failure("Allow VS Code or its helper in System Settings > Privacy & Security > Accessibility, then refocus VS Code.")
    }
    if editor == nil {
        guard let app = NSWorkspace.shared.frontmostApplication,
              let bundle = app.bundleURL?.resolvingSymlinksInPath().path,
              let executable = env["PANE_LINK_EXE"],
              URL(fileURLWithPath:executable).resolvingSymlinksInPath().path.hasPrefix(bundle+"/") else {
            throw Failure("Focus the VS Code window.")
        }
        pid = app.processIdentifier
        let ax = AXUIElementCreateApplication(pid)
        editor = ax
        selectedWindow = node(ax,"AXFocusedWindow")
    }
    guard let frame = activeFrame() else { return "inactive" }
    docs.removeAll()
    // Look up the containing web areas without traversing a long course page.
    for row in [0.35,0.6] {
        for col in 1...11 {
            let pt=CGPoint(x:frame.minX+frame.width*CGFloat(col)/12,
                           y:frame.minY+frame.height*CGFloat(row))
            var cur=hit(pt)
            for _ in 0..<64 {
                guard let el=cur else { break }
                if let role=attr(el,"AXRole") as? String, role=="AXWebArea",
                   let r=rect(el), r.width>=120, r.height>=100,
                   frame.intersection(r).height>=r.height*0.8,
                   !docs.contains(where: { $0.1 == r }) { docs.append((el,r)) }
                if let window=selectedWindow, CFEqual(window,el) { break }
                cur=node(el,"AXParent")
            }
        }
    }
    let boxes=docs.map { [Double($0.1.minX),Double($0.1.minY),Double($0.1.width),Double($0.1.height)] }
    let data=try JSONSerialization.data(withJSONObject:boxes)
    return "boxes "+String(decoding:data,as:UTF8.self)
}
func handle(_ command: String) throws -> String {
    if command=="detect" { return try detect() }
    guard activeFrame() != nil else { return "inactive" }
    let parts=command.split(separator:" ")
    if (3...4).contains(parts.count), parts[0]=="pair", let a=Int(parts[1]), let b=Int(parts[2]),
       docs.indices.contains(a), docs.indices.contains(b), a != b {
        let tracking = parts.count==4 ? String(parts[3]) : "auto"
        guard ["auto","percentage","wheel"].contains(tracking) else { throw Failure("Unknown tracking request.") }
        panes=[docs[a],docs[b]]
        guard valid() else { return "changed" }
        if tracking != "wheel" {
            bars=panes.map { findBar(CGPoint(x:$0.1.midX,y:$0.1.midY)) }
            if let left=bars[0], let right=bars[1], !CFEqual(left,right) { return try readPair() }
            if tracking == "percentage" { return "waiting" }
        }
        if startListening() { return "wheel" }
        throw Failure("No writable scrollbars or wheel access. Check macOS Accessibility and Input Monitoring.")
    }
    guard valid() else { return "changed" }
    if command=="read" { return try readPair() }
    if parts.count==3, parts[0]=="set", let index=Int(parts[1]), (0...1).contains(index), let pct=Double(parts[2]) {
        try writeBar(index,pct)
    } else if command != "poll" { throw Failure("Unknown operation.") }
    return "ok"
}
DispatchQueue.global().async {
    while let line = readLine() {
        DispatchQueue.main.sync {
            do { print(try handle(line)) }
            catch let failure as Failure { print("error "+failure.message) }
            catch { print("error The accessibility operation failed.") }
            fflush(stdout)
        }
    }
    exit(0)
}
let keepAlive = Timer.scheduledTimer(withTimeInterval: 3600, repeats: true) { _ in }
RunLoop.main.run()
