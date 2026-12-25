# Chrome Web Store listing draft

Name: Doodle Capture

Summary: Capture a page or section as editable HTML and paste it into Doodle.

## Description

Bring a website into your design workflow with Doodle Capture.

Select a section or capture the currently loaded page, copy the result, and paste it into a Doodle canvas as an editable HTML frame. Keep the text, layout, and computed styles as a starting point for your next design.

HOW TO USE

1. Open a website and click Doodle Capture in your toolbar.
2. Choose Select a section or Capture entire page.
3. Click Copy to Doodle in the capture toolbar.
4. Open an editable Doodle canvas and paste.

Captures are processed locally in your browser. The extension copies captured HTML to your clipboard; pasting into Doodle saves it through your Doodle account. Images can remain linked to their original websites.

Requires access to an editable Doodle canvas. Capture fidelity varies by website. Scroll to load lazy content before capturing. Text and layout stay editable. Fonts, video stills and canvas graphics are included when the browser can read them. Embedded frames and offscreen content can be missing. Each paste saves a separate frame and can upload its stylesheet as a canvas asset. If the HTML exceeds 3 MB or the separate stylesheet exceeds 5 MB, select a smaller section. Chrome internal pages and Chrome Web Store pages cannot be captured.

## Single purpose

Capture user-selected website content as editable HTML for import into Doodle.

## Permission justifications

- activeTab: Access only the tab where the user explicitly starts a capture, to read rendered page content and styles.
- scripting: Inject the section picker and HTML capture code into that tab after the user clicks a capture button.
- clipboardWrite: Copy the capture to the clipboard when the user clicks Copy to Doodle, so it can be pasted into a Doodle canvas.

Remote code: No. Executable extension code is bundled in the uploaded package.

## Release items still to verify

- Verify production Doodle includes the capture paste handler.
- Complete end-to-end Chrome capture/copy/paste and undo testing.
- Upload genuine screenshots of the extension and imported result.
- Provide verified support contact and a publicly hosted privacy policy describing capture, clipboard transfer, remote asset loading, and Doodle storage after paste.
- Complete dashboard privacy declarations based on the current implementation; do not assume local processing means no user-data handling.
- Confirm distribution and account details in the developer dashboard.
