import SwiftUI
import ObjectiveC

@main
struct RefApp: App {
  var body: some Scene { WindowGroup { Root() } }
}

let env = ProcessInfo.processInfo.environment
let screen = env["SCREEN"] ?? "glass"
let bgName = env["BG"] ?? "pattern"
let dark = env["DARK"] == "1"

struct BG: View {
  var body: some View {
    GeometryReader { _ in
      Image(uiImage: UIImage(contentsOfFile: Bundle.main.path(forResource: bgName, ofType: "png")!)!)
        .resizable().interpolation(.none).frame(width: 402, height: 874)
    }.ignoresSafeArea()
  }
}

struct Root: View {
  @State var v: Double = 0.4
  @State var on = true
  @State var off = false
  @State var seg = 1
  @State var tab = 0
  @State var step = 3
  var body: some View {
    ZStack(alignment: .topLeading) {
      BG()
      switch screen {
      case "glass": glass
      case "controls": controls
      case "tabbar": tabbar
      case "buttons": buttons
      case "buttonprobe": buttonprobe
      case "probe": probe
      case "introspect": introspect
      case "lensprops": lensprops
      case "sheet": sheetprobe
      case "alert": alertprobe
      default: glass
      }
    }
    .preferredColorScheme(dark ? .dark : .light)
    .statusBarHidden(true)
  }

  var glass: some View {
    // absolute positions in points, top-left origin
    ZStack(alignment: .topLeading) {
      Color.clear.frame(width: 80, height: 80).glassEffect(.regular, in: Circle()).offset(x: 24, y: 80)
      Color.clear.frame(width: 80, height: 80).glassEffect(.clear, in: Circle()).offset(x: 124, y: 80)
      Color.clear.frame(width: 80, height: 80).glassEffect(.regular.tint(.blue), in: Circle()).offset(x: 224, y: 80)
      Color.clear.frame(width: 354, height: 64).glassEffect(.regular, in: Capsule()).offset(x: 24, y: 200)
      Color.clear.frame(width: 354, height: 64).glassEffect(.clear, in: Capsule()).offset(x: 24, y: 290)
      Color.clear.frame(width: 354, height: 180).glassEffect(.regular, in: RoundedRectangle(cornerRadius: 36)).offset(x: 24, y: 390)
      Color.clear.frame(width: 354, height: 180).glassEffect(.clear, in: RoundedRectangle(cornerRadius: 36)).offset(x: 24, y: 600)
    }
  }

  var controls: some View {
    VStack(alignment: .leading, spacing: 28) {
      Slider(value: $v).frame(width: 354)
      HStack(spacing: 40) { Toggle("", isOn: $on).labelsHidden(); Toggle("", isOn: $off).labelsHidden() }
      Picker("", selection: $seg) { Text("One").tag(0); Text("Two").tag(1); Text("Three").tag(2) }.pickerStyle(.segmented).frame(width: 354)
      Stepper("", value: $step).labelsHidden()
      ProgressView(value: 0.6).frame(width: 354)
    }.padding(.leading, 24).padding(.top, 100)
  }

  var buttonprobe: some View {
    VStack(alignment: .leading, spacing: 40) {
      Button("") {}.buttonStyle(.glass).controlSize(.large)
      Button("") {}.buttonStyle(.glassProminent).controlSize(.large)
      Button("") {}.buttonStyle(.glass).controlSize(.small)
    }.padding(.leading, 24).padding(.top, 100)
  }

  var buttons: some View {
    VStack(alignment: .leading, spacing: 24) {
      Button("Glass") {}.buttonStyle(.glass).controlSize(.large)
      Button("Prominent") {}.buttonStyle(.glassProminent).controlSize(.large)
      Button { } label: { Image(systemName: "plus").font(.title2).frame(width: 44, height: 44) }.buttonStyle(.glass).buttonBorderShape(.circle)
      GlassEffectContainer(spacing: 20) {
        HStack(spacing: 8) {
          Image(systemName: "pencil").frame(width: 56, height: 56).glassEffect()
          Image(systemName: "eraser").frame(width: 56, height: 56).glassEffect()
        }
      }
    }.padding(.leading, 24).padding(.top, 100)
  }

  var tabbar: some View {
    TabView(selection: $tab) {
      Tab("Home", systemImage: "house.fill", value: 0) { BG() }
      Tab("Browse", systemImage: "square.grid.2x2.fill", value: 1) { BG() }
      Tab("Radio", systemImage: "dot.radiowaves.left.and.right", value: 2) { BG() }
      Tab("Search", systemImage: "magnifyingglass", value: 3, role: .search) { BG() }
    }
  }
}

// Probe layout from layout.json: one glass shape per cell, absolute screen points.
struct Cell { let x, y, w, h, gw, gh, r: Double; let shape: String }
let probeCells: [Cell] = {
  guard let p = Bundle.main.path(forResource: "layout", ofType: "json"),
        let d = try? Data(contentsOf: URL(fileURLWithPath: p)),
        let j = try? JSONSerialization.jsonObject(with: d) as? [String: [[String: Any]]],
        let cells = j[env["LAYOUT"] ?? "A"] else { return [] }
  return cells.map { c in
    let n = { (k: String) in (c[k] as? NSNumber)?.doubleValue ?? 0 }
    return Cell(x: n("x"), y: n("y"), w: n("w"), h: n("h"), gw: n("gw"), gh: n("gh"), r: n("r"), shape: c["shape"] as? String ?? "rect")
  }
}()
let probeGlass: Glass = env["VAR"] == "clear" ? .clear : (env["VAR"] == "tint" ? .regular.tint(.blue) : .regular)

extension Root {
  var introspect: some View { GlassRuntimeDump() }
  var lensprops: some View { LensRuntimeDump() }

  var probe: some View {
    ZStack(alignment: .topLeading) {
      ForEach(Array(probeCells.enumerated()), id: \.offset) { _, c in
        Group {
          switch c.shape {
          case "circle": Color.clear.frame(width: c.gw, height: c.gh).glassEffect(probeGlass, in: Circle())
          case "capsule": Color.clear.frame(width: c.gw, height: c.gh).glassEffect(probeGlass, in: Capsule())
          default: Color.clear.frame(width: c.gw, height: c.gh).glassEffect(probeGlass, in: RoundedRectangle(cornerRadius: c.r))
          }
        }
        .offset(x: c.x + (c.w - c.gw) / 2, y: c.y + (c.h - c.gh) / 2)
      }
    }
    .frame(width: 402, height: 874, alignment: .topLeading)
    .ignoresSafeArea()
  }
}

struct GlassRuntimeDump: UIViewRepresentable {
  func makeUIView(context: Context) -> UIView {
    let root = UIView(frame: CGRect(x: 0, y: 0, width: 402, height: 874))
    let style: UIGlassEffect.Style = env["VAR"] == "clear" ? .clear : .regular
    let effect = UIGlassEffect(style: style)
    if env["VAR"] == "tint" { effect.tintColor = UIColor.systemBlue }
    effect.isInteractive = env["INTERACTIVE"] == "1"
    let v = UIVisualEffectView(effect: effect)
    v.frame = CGRect(x: 20, y: 80, width: Double(env["W"] ?? "220") ?? 220, height: Double(env["H"] ?? "140") ?? 140)
    v.layer.cornerRadius = Double(env["R"] ?? "28") ?? 28
    v.layer.cornerCurve = .continuous
    v.clipsToBounds = true
    root.addSubview(v)
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      var s = "root \(root)\n"
      dumpObjectTree(obj: v, depth: 0, out: &s)
      if let win = v.window { s += "\nWINDOW\n"; dumpLayerTree(layer: win.layer, depth: 0, out: &s) }
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("glassdump.txt")
      try? s.write(to: url, atomically: true, encoding: .utf8)
    }
    return root
  }
  func updateUIView(_ uiView: UIView, context: Context) {}
}

func dumpLayerTree(layer: CALayer, depth: Int, out: inout String) {
  let ind = String(repeating: "  ", count: depth)
  out += "\(ind)LAYER \(type(of: layer)) \(layer) name=\(layer.name ?? "-") frame=\(layer.frame) opacity=\(layer.opacity) hidden=\(layer.isHidden) corner=\(layer.cornerRadius)/\(layer.cornerCurve.rawValue)\n"
  let mr = layer.responds(to: NSSelectorFromString("mode")); let er = layer.responds(to: NSSelectorFromString("effect")); let sr = layer.responds(to: NSSelectorFromString("smoothness"))
  out += "\(ind)  sdfdebug modeResp=\(mr) effectResp=\(er) smoothResp=\(sr)\n"
  for key in ["filters", "backgroundFilters", "compositingFilter", "contents", "contentsCenter", "contentsScale", "cornerContents", "maskedCorners", "allowsGroupOpacity", "allowsGroupBlending", "drawsAsynchronously", "effect", "gaussianRadius", "smoothness", "effectOffset", "mergeElements", "mode", "operation", "contentsZeroValueDistance", "contentsOneValueDistance", "gradientOvalization", "hitTestsAsFill"] {
    if let val = layer.value(forKey: key) { out += "\(ind)  \(key): \(describeAny(val, depth: depth + 1))\n" }
  }
  for sub in layer.sublayers ?? [] { dumpLayerTree(layer: sub, depth: depth + 1, out: &out) }
}

func describeAny(_ obj: Any, depth: Int = 0) -> String {
  let ind = String(repeating: "  ", count: depth)
  if let arr = obj as? [AnyObject] {
    var s = "[\n"
    for x in arr { s += "\(ind)  \(describeAny(x, depth: depth + 1))\n" }
    return s + ind + "]"
  }
  var s = "\(type(of: obj as AnyObject)) \(obj)"
  if let o = obj as? NSObject, (NSStringFromClass(type(of: o)).contains("CAFilter") || NSStringFromClass(type(of: o)).contains("CASDF")) {
    s += "\n" + runtimeClassInfo(NSStringFromClass(type(of: o)))
    s += memoryDump(o, bytes: 128)
    if NSStringFromClass(type(of: o)) == "CAFilter" { s += caFilterAttrs(o) }
  }
  if let o = obj as? NSObject {
    for key in ["name", "type", "inputInnerRefractionAmount", "inputInnerRefractionHeight", "inputOuterRefractionAmount", "inputOuterRefractionHeight", "inputRefractionDistance0", "inputRefractionDistance1", "inputRefractionOpacity", "inputBlurRadius", "inputBlurOpacity0", "inputBlurOpacity1", "inputBlurOpacity2", "inputBlurOpacity3", "inputBlurDistance0", "inputBlurDistance1", "inputBlurDistance2", "inputBlurDistance3", "inputFaceOpacity", "inputBleedAmount", "inputBleedHeight", "inputBleedOpacity", "inputBleedBlurRadius", "inputBleedDistance0", "inputBleedDistance1", "inputBleedDarkenBlend", "inputShadowAmount", "inputShadowHeight", "inputShadowOpacity", "inputShadowBlurRadius", "inputShadowRadius", "inputShadowDistanceOffset", "inputShadowVibrancyContribution", "inputFaceColorMatrixBlack", "inputFaceColorMatrixWhite", "inputFaceColorMatrixSaturation", "inputFaceColorMatrixFillColor", "inputFaceColorMatrixMaxLuma", "inputFaceColorMatrixMaxLumaSDR", "inputBleedColorMatrixBlack", "inputBleedColorMatrixWhite", "inputBleedColorMatrixSaturation", "inputBleedColorMatrixFillColor", "inputShadowColorMatrixBlack", "inputShadowColorMatrixWhite", "inputShadowColorMatrixSaturation", "inputShadowColorMatrixFillColor", "inputKeyFillHighlightHeight", "inputKeyFillHighlightAngle", "inputKeyFillHighlightSpread", "inputKeyFillHighlightAmount", "inputKeyFillHighlightEffectOffset", "inputKeyFillHighlightColorBias", "inputRefractionAngle", "inputAberrationAmount", "inputAberrationHeight", "inputAberrationOffset", "inputAberrationAngle", "inputRefractionAmount", "inputRefractionHeight", "inputRefractionOffset", "inputEdgeStart", "inputEdgeEnd", "inputEdgeOpacityStart", "inputEdgeOpacityEnd", "angle", "curvature", "height", "maskOffset", "amount", "color", "global", "spread", "diffuseAmountScale", "diffuseHeightScale", "diffuseSpreadScale", "fillAmount", "fillAngle", "fillColor", "fillHeight", "fillHeightOffset", "fillHeightScale", "fillSpread", "fillSpreadOffset", "fillSpreadScale", "keyAmount", "keyAngle", "keyColor", "keyHeight", "keyHeightOffset", "keyHeightScale", "keySpread", "keySpreadOffset", "keySpreadScale"] {
      let isFilter = NSStringFromClass(type(of: o)).contains("CAFilter")
      if (isFilter || o.responds(to: NSSelectorFromString(key))), let v = o.value(forKey: key) { s += " \(key)=\(v);" }
    }
  }
  return s
}

func dumpObjectTree(obj: NSObject, depth: Int, out: inout String) {
  let ind = String(repeating: "  ", count: depth)
  out += "\(ind)OBJ \(type(of: obj)) \(obj)\n"
  if let v = obj as? UIView {
    dumpLayerTree(layer: v.layer, depth: depth + 1, out: &out)
    for sub in v.subviews { dumpObjectTree(obj: sub, depth: depth + 1, out: &out) }
  }
}

struct LensRuntimeDump: UIViewRepresentable {
  func makeUIView(context: Context) -> UIView {
    let root = UIView(frame: CGRect(x: 0, y: 0, width: 402, height: 874))
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
      var s = ""
      for name in ["_UILiquidLensView", "_UILiquidLensViewSpec", "_UILiquidLensViewVariantSpec", "_UILiquidLensViewSmallVariantSpec", "_UILiquidLensViewLargeVariantSpec"] {
        s += runtimeClassInfo(name)
      }
      if let cls = NSClassFromString("_UILiquidLensView") as? UIView.Type {
        let v = cls.init(frame: CGRect(x: 80, y: 120, width: 220, height: 140))
        root.addSubview(v)
        s += "\nLENS INSTANCE\n"
        s += dumpRuntimeObject(v, depth: 0)
        if let spec = v.value(forKey: "spec") as? NSObject {
          s += "\nSPEC CLASS\n" + runtimeClassInfo(NSStringFromClass(type(of: spec)))
          s += dumpRuntimeObject(spec, depth: 0)
          s += memoryDump(spec, bytes: 192)
        }
        if let glass = v.value(forKey: "glass") as? NSObject {
          s += "\nGLASS CLASS\n" + runtimeClassInfo(NSStringFromClass(type(of: glass)))
          s += dumpRuntimeObject(glass, depth: 0)
          if let gv = glass as? UIView { dumpLayerTree(layer: gv.layer, depth: 0, out: &s) }
        }
        dumpLayerTree(layer: v.layer, depth: 0, out: &s)
      }
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("lensdump.txt")
      try? s.write(to: url, atomically: true, encoding: .utf8)
    }
    return root
  }
  func updateUIView(_ uiView: UIView, context: Context) {}
}

func runtimeClassInfo(_ name: String) -> String {
  guard let cls: AnyClass = NSClassFromString(name) else { return "CLASS \(name) missing\n" }
  var s = "CLASS \(name) \(cls)\n"
  var count: UInt32 = 0
  if let list = class_copyPropertyList(cls, &count) {
    for i in 0..<Int(count) {
      let prop = list[i]
      s += "  PROP \(String(cString: property_getName(prop))) \(String(cString: property_getAttributes(prop)!))\n"
    }
    free(list)
  }
  count = 0
  if let list = class_copyMethodList(cls, &count) {
    for i in 0..<Int(count) {
      let m = list[i]
      let imp = method_getImplementation(m)
      var info = dl_info()
      var extra = ""
      if dladdr(unsafeBitCast(imp, to: UnsafeRawPointer.self), &info) != 0, let fbase = info.dli_fbase {
        extra = " impoff=0x" + String(unsafeBitCast(imp, to: UInt.self) - unsafeBitCast(fbase, to: UInt.self), radix: 16)
      }
      s += "  METHOD \(NSStringFromSelector(method_getName(m)))\(extra)\n"
    }
    free(list)
  }
  count = 0
  if let list = class_copyIvarList(cls, &count) {
    for i in 0..<Int(count) { s += "  IVAR \(String(cString: ivar_getName(list[i])!))@0x\(String(ivar_getOffset(list[i]), radix: 16))\n" }
    free(list)
  }
  return s
}

func dumpRuntimeObject(_ obj: NSObject, depth: Int) -> String {
  let ind = String(repeating: "  ", count: depth)
  var s = "\(ind)OBJ \(type(of: obj)) \(obj)\n"
  var count: UInt32 = 0
  if let list = class_copyPropertyList(type(of: obj), &count) {
    for i in 0..<Int(count) {
      let key = String(cString: property_getName(list[i]))
      if obj.responds(to: NSSelectorFromString(key)), let v = obj.value(forKey: key) {
        s += "\(ind)  \(key): \(v) [\(type(of: v as AnyObject))]\n"
      }
    }
    free(list)
  }
  return s
}

func memoryDump(_ obj: NSObject, bytes: Int) -> String {
  let ptr = Unmanaged.passUnretained(obj).toOpaque()
  var raw = [UInt8](repeating: 0, count: bytes)
  memcpy(&raw, ptr, bytes)
  var s = "  MEMORY"
  for i in stride(from: 0, to: bytes, by: 8) {
    var v: UInt64 = 0
    for j in 0..<8 { v |= UInt64(raw[i + j]) << UInt64(j * 8) }
    let d = bitcastDouble(v)
    s += String(format: " +%02x %016llx %.6g", i, v, d)
  }
  return s + "\n"
}

func bitcastDouble(_ v: UInt64) -> Double {
  var x = v
  var d = 0.0
  memcpy(&d, &x, 8)
  return d
}

func memoryObjects(_ obj: NSObject) -> String {
  let base = Unmanaged.passUnretained(obj).toOpaque()
  var s = "  MEMOBJS"
  for off in [0x8, 0x10, 0x18, 0x20, 0x28, 0x30, 0x38, 0x40] {
    var v: UInt64 = 0
    memcpy(&v, base.advanced(by: off), 8)
    if v > 0x10000, let ptr = UnsafeRawPointer(bitPattern: UInt(v)) {
      let x = Unmanaged<AnyObject>.fromOpaque(ptr).takeUnretainedValue()
      s += " +\(String(off, radix: 16))=\(type(of: x)):\(x);"
      if let d = x as? NSDictionary {
        for (k, val) in d { s += " [\(k)=\(val)]" }
      }
    }
  }
  return s + "\n"
}

func caFilterAttrs(_ obj: NSObject) -> String {
  let base = Unmanaged.passUnretained(obj).toOpaque()
  var v: UInt64 = 0
  memcpy(&v, base.advanced(by: 0x28), 8)
  guard v > 0x10000, let ptr = UnsafeRawPointer(bitPattern: UInt(v)) else { return "  ATTR missing\n" }
  let x = Unmanaged<AnyObject>.fromOpaque(ptr).takeUnretainedValue()
  var s = "  ATTR \(type(of: x)) \(x)\n"
  if let d = x as? NSDictionary {
    for k in d.allKeys.sorted(by: { String(describing: $0) < String(describing: $1) }) {
      s += "  ATTRKV \(k)=\(String(describing: d[k]))\n"
    }
  }
  return s

}
struct SheetHost: View {
  @State var show = true
  var body: some View {
    Color.clear
      .sheet(isPresented: $show) {
        VStack(spacing: 18) {
          Text("Sheet Title").font(.headline)
          Button("Glass Action") {}.buttonStyle(.glass).controlSize(.large)
        }
        .padding(.top, 24)
        .presentationDetents([.fraction(0.4), .large])
        .presentationBackground(.regularMaterial)
      }
  }
}

struct AlertHost: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> UIViewController {
    let vc = UIViewController()
    vc.view.backgroundColor = .clear
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
      let a = UIAlertController(title: "Delete this item?", message: "This action cannot be undone.", preferredStyle: .alert)
      a.addAction(UIAlertAction(title: "Cancel", style: .cancel))
      a.addAction(UIAlertAction(title: "Delete", style: .destructive))
      vc.present(a, animated: false)
    }
    return vc
  }
  func updateUIViewController(_ vc: UIViewController, context: Context) {}
}

extension Root {
  var sheetprobe: some View { SheetHost() }
  var alertprobe: some View { AlertHost().ignoresSafeArea() }
}
