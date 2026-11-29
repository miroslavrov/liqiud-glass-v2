import SwiftUI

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
    v.frame = CGRect(x: 80, y: 120, width: 220, height: 140)
    v.layer.cornerRadius = 28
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
  if let o = obj as? NSObject {
    for key in ["name", "type", "inputInnerRefractionAmount", "inputInnerRefractionHeight", "inputOuterRefractionAmount", "inputOuterRefractionHeight", "inputRefractionDistance0", "inputRefractionDistance1", "inputRefractionOpacity", "inputBlurRadius", "inputBlurOpacity0", "inputBlurOpacity1", "inputBlurOpacity2", "inputBlurOpacity3", "inputBlurDistance0", "inputBlurDistance1", "inputBlurDistance2", "inputBlurDistance3", "inputFaceOpacity", "inputBleedAmount", "inputBleedHeight", "inputBleedOpacity", "inputBleedBlurRadius", "inputBleedDistance0", "inputBleedDistance1", "inputBleedDarkenBlend", "inputShadowAmount", "inputShadowHeight", "inputShadowOpacity", "inputShadowBlurRadius", "inputShadowRadius", "inputShadowDistanceOffset", "inputShadowVibrancyContribution", "inputAberrationAmount", "inputAberrationHeight", "inputAberrationOffset", "inputAberrationAngle", "inputRefractionAmount", "inputRefractionHeight", "inputRefractionOffset", "inputEdgeStart", "inputEdgeEnd", "inputEdgeOpacityStart", "inputEdgeOpacityEnd", "angle", "curvature", "height", "maskOffset", "amount", "color", "global", "spread", "diffuseAmountScale", "diffuseHeightScale", "diffuseSpreadScale", "fillAmount", "fillAngle", "fillColor", "fillHeight", "fillHeightOffset", "fillHeightScale", "fillSpread", "fillSpreadOffset", "fillSpreadScale", "keyAmount", "keyAngle", "keyColor", "keyHeight", "keyHeightOffset", "keyHeightScale", "keySpread", "keySpreadOffset", "keySpreadScale"] {
      if o.responds(to: NSSelectorFromString(key)), let v = o.value(forKey: key) { s += " \(key)=\(v);" }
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
