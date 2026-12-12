# Screenshot to Code

Turn a screenshot into a page you can try, inspect and revise. Start with a reference you own, such as a sketch for a card, form or landing page.

1. Open the desktop editor from Nimi Home or connect to your PC from the Web. In Nimi Center, choose a code model that accepts images and streamed tool calls. To add illustrations, choose an image model in Settings. To extract assets, choose a locator beside the extraction option after uploading a screenshot.
2. In **New → Upload**, drop a PNG or JPEG, describe anything the image does not show, then choose **Generate Code**. The text and import tabs let you start from a description or existing markup instead.
3. Try the preview at different sizes. Choose **Select & edit**, click a detail and ask for one specific change. Use **Versions** to compare revisions and **Code** to inspect the source before using it elsewhere.

**Save and return.** In **Projects**, name a copy and choose **Save copy** to store the references, versions and pending edit instruction in your Nimi App storage. After reopening the editor, use **Projects → Open** to resume without a model call. Each saved copy can hold up to 16 MiB. The download button makes a ZIP with `index.html` and embedded images; external links still need a network connection. Saving a project and exporting its code are separate actions. To inspect model steps, enable **Settings → Record future model and tool calls** before generating. Recording is off by default. **View agent runs** then shows the prompts, visible responses, tool inputs and outputs, and final HTML stored in Nimi App storage. The run viewer lets you prune runs older than seven days.

**Compare models.** To see two versions of a new page, choose a second code model with the Nimi button and check the comparison option before generating. Both models receive the same input and may charge separately. For a batch, follow **Settings → View agent runs → Run** to save a set of screenshots or text briefs. Choose model configurations and select **Run Evals**. Each selected model receives each selected input. The App saves attempt status and generated HTML in Nimi App storage. Open **Sessions** to review attempts and add notes, or **Compare** to inspect outputs for the same input. **Best of N** also accepts local HTML files and exports votes. After a timeout, review the attempt before starting another chargeable request.

**Your inputs.** The selected model may receive your screenshots, prompts, prototype code and edit history. Cloud routes can incur provider charges. Remove private details and secrets first. Generated pages may contain scripts and load network resources. The editor isolates its preview; exported code runs outside that boundary. Review it before opening it with sensitive data or publishing it. The App does not publish a site for you.

**Shared design systems.** Design systems are saved in your Nimi App storage and stay available across both the desktop and Web editors. Select the palette beside the output format to create or choose a design system. You can generate pages without a design system.

**Desktop and Web access.** The desktop App uses Nimi on this PC. Hosted Web requires a registered HTTPS source, sign-in and approval on your primary PC. In Home, open the imported edition to return to a project saved in that installation. URL capture and screen recording require you to select a window and allow screen capture on your device.

[Upstream project](https://github.com/abi/screenshot-to-code) by Abi Raja and contributors, under the [original MIT license](https://github.com/abi/screenshot-to-code/blob/main/LICENSE). [Help or report a problem](https://github.com/nimiplatform/screenshot-to-code/issues).
