//
//  ViewController.swift
//  IDontLikeCookies
//

import Cocoa
import SafariServices
import WebKit
import StoreKit

let extensionBundleIdentifier = "de.janbauer.IDontLikeCookies.Extension"
let subscriptionProductID     = "de.janbauer.IDontLikeCookies.yearly"

class ViewController: NSViewController, WKNavigationDelegate, WKScriptMessageHandler {

    @IBOutlet var webView: WKWebView!
    private var product: Product?

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.navigationDelegate = self
        webView.configuration.userContentController.add(self, name: "controller")

        if let url = Bundle.main.url(forResource: "Main", withExtension: "html", subdirectory: "Base.lproj")
            ?? Bundle.main.url(forResource: "Main", withExtension: "html") {
            webView.loadFileURL(url, allowingReadAccessTo: Bundle.main.resourceURL!)
        }

        Task { await loadProduct() }
    }

    // MARK: - WebView loaded
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { await checkStatusAndShow() }
    }

    // MARK: - Check subscription status
    func checkStatusAndShow() async {
        let enabled = await withCheckedContinuation { continuation in
            SFSafariExtensionManager.getStateOfSafariExtension(
                withIdentifier: extensionBundleIdentifier
            ) { state, _ in
                continuation.resume(returning: state?.isEnabled ?? false)
            }
        }

        var status = "none"

        for await result in Transaction.currentEntitlements {
            guard case .verified(let tx) = result,
                  tx.productID == subscriptionProductID else { continue }
            guard let expiry = tx.expirationDate else { continue }

            if expiry > Date() {
                status = tx.offerID != nil ? "trial" : "active"
            } else {
                status = "expired"
            }
            break
        }

        let s = status
        let e = enabled
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript("show('\(s)', \(e))")
        }
    }

    // MARK: - Load product
    func loadProduct() async {
        do {
            let products = try await Product.products(for: [subscriptionProductID])
            guard let p = products.first else { return }
            self.product = p

            let price = p.displayPrice
            let trialText = L("14 Tage kostenlos testen, dann", "14 days free, then") + " \(price)/Jahr"

            DispatchQueue.main.async {
                self.webView.evaluateJavaScript("updateProduct('\(price)', '\(trialText)')")
            }
        } catch {
            print("[IDontLikeCookies] Product load error: \(error)")
        }
    }

    // MARK: - JS Messages
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let body = message.body as? String else { return }
        switch body {
        case "open-preferences":
            SFSafariApplication.showPreferencesForExtension(
                withIdentifier: extensionBundleIdentifier
            ) { _ in
                DispatchQueue.main.async { NSApplication.shared.terminate(nil) }
            }
        case "subscribe":
            Task { await self.subscribe() }
        case "restore":
            Task { await self.restore() }
        default: break
        }
    }

    // MARK: - Subscribe
    func subscribe() async {
        guard let product = product else {
            showAlert(
                L("Produkt nicht gefunden", "Product not found"),
                info: L("Bitte prüfe deine Internetverbindung.", "Please check your internet connection.")
            )
            return
        }
        do {
            let result = try await product.purchase()
            switch result {
            case .success(let verification):
                if case .verified(let tx) = verification {
                    await tx.finish()
                    await checkStatusAndShow()
                }
            case .userCancelled: break
            case .pending:
                showAlert(
                    L("Ausstehend", "Pending"),
                    info: L("Dein Kauf wird gerade verarbeitet.", "Your purchase is being processed.")
                )
            @unknown default: break
            }
        } catch {
            showAlert(L("Fehler beim Kauf", "Purchase failed"), info: error.localizedDescription)
        }
    }

    // MARK: - Restore
    func restore() async {
        do {
            try await AppStore.sync()
            var found = false
            for await result in Transaction.currentEntitlements {
                if case .verified(let tx) = result, tx.productID == subscriptionProductID {
                    found = true
                    break
                }
            }
            if found {
                await checkStatusAndShow()
            } else {
                showAlert(
                    L("Kein Kauf gefunden", "No purchase found"),
                    info: L(
                        "Es wurde kein früherer Kauf für diesen Account gefunden.",
                        "No previous purchase was found for this account."
                    )
                )
            }
        } catch {
            showAlert(L("Fehler", "Error"), info: error.localizedDescription)
        }
    }

    // MARK: - Helpers

    /// Returns German string if system language is DE/AT/CH, otherwise English.
    func L(_ de: String, _ en: String) -> String {
        let lang = Locale.current.language.languageCode?.identifier ?? "en"
        return lang == "de" ? de : en
    }

    func showAlert(_ title: String, info: String) {
        DispatchQueue.main.async {
            let alert = NSAlert()
            alert.messageText = title
            alert.informativeText = info
            alert.runModal()
        }
    }
}
