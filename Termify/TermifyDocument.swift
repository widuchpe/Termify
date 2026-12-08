import Foundation

/// Public values shared by the website build and the bundled iOS interface.
/// Administrative keys and PHP secrets must never be added here.
struct TermifyConfiguration: Codable {
    let schemaVersion: Int
    let siteOrigin: String
    let supabaseURL: String
    let supabaseAnonKey: String
    let requiredMigrations: [String]
}

/// Bundles the local interface under the production origin without fetching app code remotely.
enum TermifyDocument {
    static let names: Set<String> = ["app", "index", "blog", "prywatnosc", "regulamin"]

    static func html(named name: String, bundle: Bundle = .main) throws -> String {
        guard names.contains(name) else { throw CocoaError(.fileReadNoPermission) }
        var html = try resource(name, extension: "html", bundle: bundle)
        if name == "app" {
            html = html.replacingOccurrences(of: "data-platform=\"web\"", with: "data-platform=\"native\"")
            let config = try configuration(bundle: bundle)
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
            let data = try encoder.encode(config)
            guard let json = String(data: data, encoding: .utf8),
                  html.components(separatedBy: "<!-- TERMIFY_PUBLIC_CONFIG -->").count == 2 else {
                throw CocoaError(.fileReadCorruptFile)
            }
            // Escape HTML delimiters before placing public configuration in a script.
            let safeJSON = json.replacingOccurrences(of: "<", with: "\\u003c")
            html = html.replacingOccurrences(
                of: "<!-- TERMIFY_PUBLIC_CONFIG -->",
                with: "<script>window.TermifyConfig = Object.freeze(\(safeJSON));</script>"
            )
            let styles = try resource("termify", extension: "css", bundle: bundle)
            html = html.replacingOccurrences(
                of: "<link rel=\"stylesheet\" href=\"termify.css\">",
                with: "<style>\(styles)</style>"
            )
            for script in ["termify-core", "termify-app"] {
                let code = try resource(script, extension: "js", bundle: bundle)
                html = html.replacingOccurrences(
                    of: "<script src=\"\(script).js\"></script>",
                    with: "<script>\(code)</script>"
                )
            }
        }
        return html
    }

    static func configuration(bundle: Bundle = .main) throws -> TermifyConfiguration {
        let json = try resource("termify-config", extension: "json", bundle: bundle)
        let config = try JSONDecoder().decode(TermifyConfiguration.self, from: Data(json.utf8))
        guard config.schemaVersion == 1,
              let origin = URL(string: config.siteOrigin),
              origin.scheme == "https", origin.host != nil,
              origin.user == nil, origin.password == nil, origin.query == nil, origin.fragment == nil,
              origin.path.isEmpty || origin.path == "/",
              let backend = URL(string: config.supabaseURL),
              backend.scheme == "https", backend.host != nil,
              !config.supabaseAnonKey.isEmpty else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return config
    }

    static func origin(bundle: Bundle = .main) throws -> URL {
        let config = try configuration(bundle: bundle)
        guard let url = URL(string: config.siteOrigin) else { throw CocoaError(.fileReadCorruptFile) }
        return url
    }

    private static func resource(_ name: String, extension fileExtension: String, bundle: Bundle) throws -> String {
        guard let url = bundle.url(forResource: name, withExtension: fileExtension) else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try String(contentsOf: url, encoding: .utf8)
    }
}
