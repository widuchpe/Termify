import SwiftUI
import WebKit

#if os(iOS)
import UIKit

private enum TermifyPalette {
    static let brown = Color(red: 82 / 255, green: 47 / 255, blue: 28 / 255)
    static let cream = Color(red: 245 / 255, green: 239 / 255, blue: 232 / 255)
}

struct ContentView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var reloadID = UUID()
    @State private var isLoading = true
    @State private var loadError: String?
    @State private var showsPrivacy = false
    @State private var introFinished = false

    private var showsLoading: Bool {
        loadError == nil && (isLoading || !introFinished)
    }

    var body: some View {
        ZStack {
            TermifyPalette.cream.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Text("Termify")
                        .font(.system(.largeTitle, design: .rounded, weight: .bold))
                        .padding(.vertical, 10)
                    Spacer()
                    Menu {
                        Button("Polityka prywatności", systemImage: "hand.raised") {
                            showsPrivacy = true
                        }
                        Button("Wczytaj ponownie", systemImage: "arrow.clockwise", action: reload)
                    } label: {
                        Image(systemName: "ellipsis")
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Opcje aplikacji")
                }
                .foregroundStyle(TermifyPalette.brown)
                .padding(.leading, 22)
                .padding(.trailing, 10)
                .background(TermifyPalette.cream)

                TermifyWebView(resource: "app", isLoading: $isLoading, loadError: $loadError)
                    .id(reloadID)
                    .ignoresSafeArea(.container, edges: .bottom)
            }
            .accessibilityHidden(showsLoading)
            .allowsHitTesting(!showsLoading)

            if let loadError {
                ContentUnavailableView {
                    Label("Nie udało się otworzyć aplikacji", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(loadError)
                } actions: {
                    Button("Spróbuj ponownie", action: reload)
                        .buttonStyle(.borderedProminent)
                }
                .background(TermifyPalette.cream.ignoresSafeArea())
            }

            if showsLoading {
                TermifyLoadingView()
                    .transition(.opacity)
                    .zIndex(1)
            }
        }
        .tint(TermifyPalette.brown)
        .preferredColorScheme(showsLoading ? .dark : .light)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: showsLoading)
        .sheet(isPresented: $showsPrivacy) {
            PrivacyView(isPresented: $showsPrivacy)
        }
        .task(id: reloadID) {
            // Give the mark time to resolve; network work runs concurrently.
            do { try await Task.sleep(for: .milliseconds(1700)) }
            catch { return }
            introFinished = true
        }
    }

    private func reload() {
        loadError = nil
        introFinished = false
        isLoading = true
        reloadID = UUID()
    }
}

private struct TermifyLoadingView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            TermifyPalette.brown.ignoresSafeArea()
            VStack(spacing: 28) {
                if reduceMotion || scenePhase != .active {
                    AssemblingMark(values: MarkMotion.settled)
                } else {
                    Color.clear
                        .frame(width: 220, height: 220)
                        .keyframeAnimator(initialValue: MarkMotion()) { _, values in
                            AssemblingMark(values: values)
                        } keyframes: { _ in
                            KeyframeTrack(\.separation) {
                                CubicKeyframe(82, duration: 0.25)
                                SpringKeyframe(0, duration: 0.65, spring: .bouncy)
                                LinearKeyframe(0, duration: 1.15)
                                CubicKeyframe(70, duration: 0.45)
                            }
                            KeyframeTrack(\.rotation) {
                                CubicKeyframe(-190, duration: 0.25)
                                SpringKeyframe(0, duration: 0.65, spring: .bouncy)
                                LinearKeyframe(0, duration: 1.15)
                                CubicKeyframe(-140, duration: 0.45)
                            }
                            KeyframeTrack(\.scale) {
                                CubicKeyframe(0.82, duration: 0.4)
                                SpringKeyframe(1.12, duration: 0.25, spring: .bouncy)
                                SpringKeyframe(1, duration: 0.35, spring: .snappy)
                                LinearKeyframe(1, duration: 1.05)
                                CubicKeyframe(0.82, duration: 0.45)
                            }
                            KeyframeTrack(\.halo) {
                                LinearKeyframe(0, duration: 0.65)
                                CubicKeyframe(1, duration: 0.65)
                                LinearKeyframe(1, duration: 0.75)
                                LinearKeyframe(0, duration: 0.45)
                            }
                        }
                }
                VStack(spacing: 8) {
                    Text("Termify")
                        .font(.system(.title, design: .rounded, weight: .semibold))
                    Text("Twój czas. Dobrze zaplanowany.")
                        .font(.subheadline)
                        .foregroundStyle(TermifyPalette.cream.opacity(0.7))
                }
                .foregroundStyle(TermifyPalette.cream)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Wczytywanie Termify")
    }
}

private struct MarkMotion {
    var separation: CGFloat = 70
    var rotation: Double = -140
    var scale: CGFloat = 0.82
    var halo: CGFloat = 0

    static let settled = MarkMotion(separation: 0, rotation: 0, scale: 1, halo: 1)
}

private struct AssemblingMark: View {
    let values: MarkMotion

    var body: some View {
        ZStack {
            Circle()
                .stroke(TermifyPalette.cream.opacity(0.18 * (1 - values.halo)), lineWidth: 1)
                .frame(width: 170, height: 170)
                .scaleEffect(0.65 + values.halo * 0.6)
            RoundedRectangle(cornerRadius: 7)
                .fill(TermifyPalette.cream)
                .frame(width: 24, height: 110)
                .rotationEffect(.degrees(-values.rotation * 0.65))
                .offset(x: values.separation * 0.65, y: 8 + values.separation * 0.4)
            RoundedRectangle(cornerRadius: 7)
                .fill(TermifyPalette.cream)
                .frame(width: 104, height: 24)
                .rotationEffect(.degrees(values.rotation))
                .offset(x: -values.separation * 0.65, y: -35 - values.separation * 0.35)
            Circle()
                .fill(Color(red: 188 / 255, green: 147 / 255, blue: 115 / 255))
                .frame(width: 9, height: 9)
                .offset(x: 70 + values.halo * 30, y: -65 - values.halo * 25)
                .opacity(1 - values.halo)
        }
        .scaleEffect(values.scale)
        .frame(width: 220, height: 220)
        .accessibilityHidden(true)
    }
}

private struct PrivacyView: View {
    @Binding var isPresented: Bool
    @State private var isLoading = true
    @State private var loadError: String?

    var body: some View {
        NavigationStack {
            TermifyWebView(resource: "prywatnosc", isLoading: $isLoading, loadError: $loadError)
                .overlay {
                    if let loadError {
                        Text(loadError).padding().background(.regularMaterial)
                    }
                }
                .navigationTitle("Prywatność")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Gotowe") { isPresented = false }
                    }
                }
        }
    }
}


#else
// Xcode's multiplatform template can also preview the bundled interface on macOS.
struct ContentView: View {
    @State private var page = WebPage()
    @State private var loadError: String?

    var body: some View {
        WebView(page)
            .overlay {
                if let loadError { Text(loadError).padding().background(.regularMaterial) }
            }
            .task {
                do {
                    let url = try TermifyDocument.origin().appendingPathComponent("app.html")
                    let html = try TermifyDocument.html(named: "app")
                    for try await _ in page.load(simulatedRequest: URLRequest(url: url), responseHTML: html) {}
                } catch {
                    loadError = "Nie można wczytać aplikacji Termify."
                }
            }
    }
}
#endif

#Preview {
    ContentView()
}
