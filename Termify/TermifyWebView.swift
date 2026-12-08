import SwiftUI
import WebKit

#if os(iOS)
import UIKit

/// A persistent WebKit data store preserves the existing website's login session.
struct TermifyWebView: UIViewControllerRepresentable {
    let resource: String
    @Binding var isLoading: Bool
    @Binding var loadError: String?

    func makeUIViewController(context: Context) -> TermifyWebController {
        let controller = TermifyWebController()
        controller.onLoading = { isLoading = $0 }
        controller.onError = { loadError = $0 }
        controller.initialResource = resource
        return controller
    }

    func updateUIViewController(_ controller: TermifyWebController, context: Context) {
        controller.onLoading = { isLoading = $0 }
        controller.onError = { loadError = $0 }
    }

    static func dismantleUIViewController(_ controller: TermifyWebController, coordinator: ()) {
        controller.loadingTimeout?.cancel()
        controller.webView.configuration.userContentController.removeScriptMessageHandler(forName: "termifyReady")
        controller.webView.stopLoading()
        controller.webView.navigationDelegate = nil
        controller.webView.uiDelegate = nil
        controller.onLoading = nil
        controller.onError = nil
    }
}

@MainActor
final class TermifyWebController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let webView = WKWebView(frame: .zero, configuration: {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        // Pass the iPhone's preference order before the bundled page initializes.
        if let data = try? JSONEncoder().encode(Locale.preferredLanguages),
           let languages = String(data: data, encoding: .utf8) {
            configuration.userContentController.addUserScript(WKUserScript(
                source: "window.termifyPreferredLanguages = \(languages);",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            ))
        }
        return configuration
    }())
    var loadingTimeout: Task<Void, Never>?
    private var appIsReady = false
    private var currentResource = "app"
    var initialResource = "app"
    private var pendingDocumentURL: URL?
    var onLoading: ((Bool) -> Void)?
    var onError: ((String?) -> Void)?

    override func loadView() {
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.96, green: 0.94, blue: 0.91, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.configuration.userContentController.add(self, name: "termifyReady")
        loadResource(initialResource)
    }

    func loadResource(_ name: String, query: String? = nil) {
        appIsReady = false
        currentResource = name
        loadingTimeout?.cancel()
        loadingTimeout = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(45)) }
            catch { return }
            self?.onLoading?(false)
            self?.onError?("Wczytywanie trwa zbyt długo. Sprawdź połączenie i spróbuj ponownie.")
        }
        do {
            let html = try TermifyDocument.html(named: name)
            let origin = try TermifyDocument.origin()
            var components = URLComponents(url: origin.appendingPathComponent("\(name).html"), resolvingAgainstBaseURL: false)
            components?.percentEncodedQuery = query
            // Relative PHP requests use the production HTTPS server.
            // Only public HTML is bundled; server credentials stay on the server.
            guard let url = components?.url else { throw URLError(.badURL) }
            pendingDocumentURL = url
            webView.loadSimulatedRequest(URLRequest(url: url), responseHTML: html)
        } catch {
            loadingTimeout?.cancel()
            onLoading?(false)
            onError?("Nie można odczytać plików aplikacji. Spróbuj ponownie.")
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        onError?(nil)
        onLoading?(true)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pendingDocumentURL = nil
        // The app restores its session after the HTML document finishes loading.
        if currentResource != "app" || appIsReady {
            loadingTimeout?.cancel()
            onLoading?(false)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "termifyReady", message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == (try? TermifyDocument.origin())?.host else { return }
        appIsReady = true
        loadingTimeout?.cancel()
        onError?(nil)
        onLoading?(false)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handle(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handle(error)
    }

    private func handle(_ error: Error) {
        let cocoaError = error as NSError
        guard !(cocoaError.domain == NSURLErrorDomain && cocoaError.code == NSURLErrorCancelled) else { return }
        loadingTimeout?.cancel()
        onLoading?(false)
        onError?("Sprawdź połączenie z internetem i spróbuj ponownie.")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        onLoading?(false)
        onError?("Widok aplikacji został zamknięty przez system. Wczytaj aplikację ponownie.")
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url == pendingDocumentURL, navigationAction.navigationType == .other {
            decisionHandler(.allow)
            return
        }
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        guard isMainFrame else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.cancel)
        if url.scheme == "https", url.host == (try? TermifyDocument.origin())?.host,
           TermifyDocument.names.contains(url.deletingPathExtension().lastPathComponent) {
            loadResource(
                url.deletingPathExtension().lastPathComponent,
                query: URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedQuery
            )
        } else if let scheme = url.scheme,
                  ["https", "http", "mailto", "tel", "sms"].contains(scheme) {
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                guard !opened, let self,
                      self.presentedViewController == nil,
                      self.viewIfLoaded?.window != nil else { return }
                let message = url.scheme == "tel"
                    ? "Nie można rozpocząć połączenia na tym urządzeniu. Numer salonu: " + String(url.absoluteString.dropFirst(4))
                    : "Nie można otworzyć tego odnośnika na urządzeniu."
                let alert = UIAlertController(title: "Termify", message: message, preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "OK", style: .default))
                self.present(alert, animated: true)
            }
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard presentedViewController == nil, viewIfLoaded?.window != nil else { completionHandler(); return }
        let alert = UIAlertController(title: frame.securityOrigin.host, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard presentedViewController == nil, viewIfLoaded?.window != nil else { completionHandler(false); return }
        let alert = UIAlertController(title: "Termify", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Anuluj", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "Potwierdź", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard presentedViewController == nil, viewIfLoaded?.window != nil else { completionHandler(nil); return }
        let alert = UIAlertController(title: frame.securityOrigin.host, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Anuluj", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text)
        })
        present(alert, animated: true)
    }
}

#endif
