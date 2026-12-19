"""Playwright WebKit (headless WPE on Linux), tablet and phone interactions."""

from browser import server, sync_playwright, run_touch

if __name__ == "__main__":
    httpd, url = server()
    try:
        with sync_playwright() as pw:
            browser = pw.webkit.launch(
                executable_path=pw.webkit.executable_path, headless=True
            )
            print("WebKit", browser.version, flush=True)
            run_touch(browser, url)
            browser.close()
    finally:
        httpd.shutdown()
