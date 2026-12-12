# Screenshot to Code for Nimi

The `nimi` branch integrates the upstream editor, not a separate demo. See the [English introduction](NIMI_APP.md) or [中文介绍](NIMI_APP.zh-CN.md). Abi Raja's original [MIT license](LICENSE) applies; the Electron scaffold has its own [notice](licenses/nimi-app-template.txt).

## Develop this edition

Use Node 24 and the pnpm version declared in the root `package.json`. Run `pnpm install --frozen-lockfile`. With Nimi Home and its Runtime running, use `pnpm run dev` for the supervised Desktop editor. For existing development data, list the current registrations with `pnpm exec nimi-app dev --list-registrations` and explicitly resume the intended registration. Use the Nimi button at the edge of the window to choose models. The editor uses the selected routes without a separate FastAPI service. Hosted Web development uses `pnpm exec nimi-app dev --platform web` and requires an exact, admitted HTTPS development origin, client ID and redirect URI. The immutable production bundle alone does not admit that source.

Use `pnpm exec nimicoding doctor` for the managed projections. `pnpm exec nimi-app test` runs the renderer tests and retained Python suite (install the `backend/` Poetry environment first). On a matching machine run `pnpm exec nimi-app build --target macos-aarch64 --production` or use `windows-x86_64`, then `pnpm exec nimi-app pack --target <target> --production`. Build the hosted bundle with `pnpm run build:web:release` and the `NIMI_WEB_VERSION` and unused `NIMI_WEB_ARCHIVE` path required by the managed Web workflow. `pnpm exec nimi-app check --storefront --production` checks the bilingual Storefront v2; it does not publish it.

### Integration status — 0.1.1 pre-release

The macOS supervised editor has exercised importing interactive HTML, asking the selected model to change its heading, switching between the two versions and using the preserved button. A downloaded ZIP contained the HTML and an extracted PNG referenced by its relative path. The design library's local create, edit, read and delete actions were exercised in the editor.

Run Evals, Sessions, Compare and Best of N now use Nimi App storage and the editor's configured model runner. On macOS a batch with the Sketch library screenshot completed, persisted its output and displayed a working three-item list in Compare. A separate text brief recorded a rejected request and a provider failure. The run viewer preserves failed attempts. Best of N also accepted two user-selected HTML files, rendered both interactions and downloaded a CSV containing the vote. Detailed diagnostics are opt-in. For local HTML comparisons, embed dependent assets in each HTML file.

The installed edition completed an in-place macOS arm64 local update from 0.1.0 to 0.1.1. The new Host reopened an explicitly saved prior-version project, its working button and its unsent edit. A fresh model edit changed the heading to “Edition 011”. A downloaded ZIP contained that source and its 68-byte PNG. After stopping and launching the Host again from Home, Projects reopened both versions and the second unsent note. The accepted production archive SHA-256 was `4495a6887067085c280ef96e7548d255d0a2b52696e1035f0ac15379b3ce8723` (no Developer ID signature or notarization). The Web bundle SHA-256 was `2c817d7017846f5ffc294f667e95a69433ed6e69a0e59219c224c2b9e5128a82`. Both packaged copies of the upstream license match the original Git blob.

The supervised editor also ran a two-configuration comparison, showed a per-model streaming-tools error alongside a working variant, and retained the typed edit when cancelled. The model inspected a 342×684 mobile screenshot. A real image generation call returned an image. From a separate reference it produced a cutout whose exported PNG retained the original fully opaque pixels, then changed the vase colour and exported the new JPEG. The tested `vision.locate` configuration had no selectable target. The hosted cross-App permission flow remains unqualified.

Earlier development acceptance covered screenshot-to-HTML, selected-element editing, a short uploaded WebM converted to MP4 and explicitly reopening a saved project with an unsent edit after restarting its supervised Host. The developer and imported routes have separate acceptance records.

The installed URL tab opened the selected public website in Chrome after its native confirmation. Screen capture reached the OS window selector; returning a selected frame and recording a new clip still need confirmation. The local install reused existing App access. Fresh permission grants and cross-account recovery have not been exercised.

Current checks passed with 63 renderer tests (6 skipped), frontend lint and TypeScript. The retained backend passed 280 tests, and Pyright reported 0 errors and 36 warnings. The Home inventory repair passed its targeted 44 tests. Storefront production check and revision 1 pack passed with five images. At inspection, the publisher repository had immutable Releases disabled and returned no active tag rulesets. The present worktree has no publisher Release, signed attestation or Registry submission for this version.

Hosted Web development is waiting for its registered HTTPS origin, redirect URI and public client ID. The versioned ZIP can be checked locally. Windows x64 installation will be exercised on a Windows host. The public listing requires a publisher Release and Registry admission.

## Original upstream README

The following describes the **independent upstream distribution**, including its separate hosted service, historical model choices and self-hosting instructions. It is not a setup guide for the Nimi edition.

Convert screenshots, mockups, Figma designs, and screen recordings into clean, functional code using AI. The easiest way to try this is using [the hosted version at screenshottocode.com](https://screenshottocode.com), independently run by evolvAI LLC (email: screenshottocode@evolvai.biz).

https://github.com/user-attachments/assets/ec08a5e6-9606-41c5-b03a-1bf47dfeba75


Supported stacks:

- HTML + Tailwind
- HTML + CSS
- React + Tailwind
- Vue + Tailwind
- Bootstrap
- Ionic + Tailwind

Default AI models:

- Gemini 3 Flash Preview and Gemini 3.1 Pro Preview - the best models
- GPT-5.5 and GPT-5.4 Mini
- Claude Opus 4.6, Claude Opus 4.8
- z-image-turbo (using Replicate) for image generation

See the [Examples](#-examples) section below for more demos.

Screenshot to Code also supports taking a screen recording of a website in action and turning that into a functional prototype.

![google in app quick 3](https://github.com/abi/screenshot-to-code/assets/23818/8758ffa4-9483-4b9b-bb66-abd6d1594c33)

## 🛠 Getting Started

Choose the path that fits what you want to do:

- **Run locally:** best if you want to customize, self-host, or contribute.
- **Use the hosted app:** the fastest way to try Screenshot to Code with no local setup. <a href="https://screenshottocode.com/?utm_source=github&utm_medium=readme&utm_campaign=oss_readme&utm_content=getting_started_cta" target="_blank" rel="noopener noreferrer">Open the hosted app →</a>

Running locally requires API keys and a backend/frontend setup. The app has a React/Vite frontend and a FastAPI backend.

### API keys

You need **at least one** model provider key (OpenAI, Anthropic, or Gemini).
**Gemini and Replicate are strongly recommended for the best quality of
screenshot-to-code accuracy** — Gemini powers asset extraction (reusing the
real logos/images from your screenshot) and Replicate powers image
generation, background removal, and image editing. Adding all four keys gives
the best results and lets you compare multiple models per generation.

| Key | Required? | What it unlocks |
|-----|-----------|-----------------|
| `OPENAI_API_KEY` | One of these three | GPT code-gen variants (GPT-5.5, GPT-5.4 Mini) |
| `ANTHROPIC_API_KEY` | One of these three | Claude code-gen variants (Opus 5, Opus 4.8, Fable 5, Sonnet 4.6) |
| `GEMINI_API_KEY` | One of these three — **strongly recommended** | Gemini code-gen variants (3 Flash, 3.1 Pro); extracts real assets from the screenshot; required for video mode |
| `REPLICATE_API_KEY` | **Strongly recommended** | Image editing, background removal, and Replicate-backed image generation — without it, `edit_images` and `remove_backgrounds` are unavailable |

With more keys, the app automatically picks a stronger mix of models per
variant; with a single key it uses that provider's models only.

If you'd like to run the app with Ollama open-source models (not recommended due to poor-quality results), [follow this comment](https://github.com/abi/screenshot-to-code/issues/354#issuecomment-2435479853).

Run the backend (I use Poetry for package management; run `pip install --upgrade poetry` if you don't have it):

```bash
cd backend
echo "OPENAI_API_KEY=sk-your-key" > .env
echo "ANTHROPIC_API_KEY=your-key" >> .env
echo "GEMINI_API_KEY=your-key" >> .env
echo "REPLICATE_API_KEY=r8_your-key" >> .env
poetry install
# Install the Chromium browser used by the screenshot preview tool.
# On Linux, use `poetry run playwright install --with-deps chromium` to also
# install the required system libraries (needs sudo/apt).
poetry run playwright install chromium
poetry env activate
# run the printed command, e.g. source /path/to/venv/bin/activate
poetry run uvicorn main:app --reload --port 7001
```

You can also set up OpenAI, Anthropic, and Gemini keys using the settings dialog in the frontend (click the gear icon after loading the app). Replicate must be configured in `backend/.env` as `REPLICATE_API_KEY`. The Settings dialog also shows whether **screenshot preview** is available on your backend.

> **Screenshot preview** (optional) lets the agent render its own generated page in a headless browser and visually check its work. It's enabled automatically once Chromium is installed (the `playwright install chromium` step above, or automatically in the Docker image). If Chromium is missing, the app just skips the tool — the Settings dialog shows whether it's available.

Run the frontend:

```bash
cd frontend
pnpm install
pnpm dev
```

Open http://localhost:5173 to use the app.

If you prefer to run the backend on a different port, update `VITE_WS_BACKEND_URL` in `frontend/.env.local`.

## Docker

If you have Docker installed, run this from the root directory:

```bash
echo "OPENAI_API_KEY=sk-your-key" > .env
docker-compose up -d --build
```

The app will be up and running at http://localhost:5173. Note that you can't develop the application with this setup, as file changes won't trigger a rebuild.

## 🙋‍♂️ FAQs

- **I'm running into an error when setting up the backend. How can I fix it?** [Try this](https://github.com/abi/screenshot-to-code/issues/3#issuecomment-1814777959). If that still doesn't work, open an issue.
- **How do I get an OpenAI API key?** See https://github.com/abi/screenshot-to-code/blob/main/Troubleshooting.md
- **How can I configure an OpenAI proxy?** If you're not able to access the OpenAI API directly, for example because of country restrictions, you can try a VPN or configure the OpenAI base URL to use a proxy. Set `OPENAI_BASE_URL` in `backend/.env` or directly in the UI in the settings dialog. Make sure the URL has `v1` in the path, for example: `https://xxx.xxxxx.xxx/v1`.
- **How can I update the backend host that my frontend connects to?** Configure `VITE_HTTP_BACKEND_URL` and `VITE_WS_BACKEND_URL` in `frontend/.env.local`. For example, set `VITE_HTTP_BACKEND_URL=http://124.10.20.1:7001`.
- **Seeing UTF-8 errors when running the backend?** On Windows, open the `.env` file with Notepad++, then go to Encoding and select UTF-8.
- **How can I provide feedback?** For feedback, feature requests, and bug reports, open an issue or ping me on [Twitter](https://twitter.com/_abi_).

## 📚 Examples

**NYTimes**

| Original                                                                                                                                                        | Replica                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img width="1238" alt="Screenshot 2023-11-20 at 12 54 03 PM" src="https://github.com/user-attachments/assets/6b0ae86c-1b0f-4598-a578-c7b62205b3e2"> | <img width="1435" height="737" alt="Screenshot 2026-06-15 at 3 06 37 PM" src="https://github.com/user-attachments/assets/48f0ab94-5fdc-41e7-ad6e-b4ad7ef69ae1" /> |


**Instagram**

https://github.com/user-attachments/assets/a335a105-f9cc-40e6-ac6b-64e5390bfc21

**Hacker News**


https://github.com/user-attachments/assets/205cb5c7-9c3c-438d-acd4-26dfe6e077e5
