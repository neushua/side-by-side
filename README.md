# Side-by-Side AI Compare

Neushua Studio. One prompt in Chrome's side panel, answered by the models you choose.

![Side panel, light theme](docs/screenshot-light.png)

This is a Manifest V3 extension. It is not a Chrome Web Store listing, and it does not take payment.

## Bring your own key

You use your own API keys for OpenAI, Anthropic, Google Gemini, and OpenRouter. There is no Neushua Studio account and no backend. Each request goes from this browser straight to the provider you selected.

Keys are stored only in `chrome.storage.local` on this device. They are sent only to that provider, and they are never logged. Prompts and page selections are not saved.

## Install the unpacked extension

1. Download `neushua-studio-side-by-side-v0.1.0.zip` from the release.
2. Unzip it. The folder you load must contain `manifest.json` at its top level.
3. Open `chrome://extensions`.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and choose that folder.
6. Pin **Side-by-Side AI Compare**. Click the toolbar icon to open the side panel.
7. Open **Settings** and save the keys for the providers you want to call.

Create keys at [OpenAI](https://platform.openai.com/api-keys), [Anthropic](https://console.anthropic.com/settings/keys), [Google AI Studio](https://aistudio.google.com/apikey), and [OpenRouter](https://openrouter.ai/keys). Prices in Settings are editable estimates, not a bill.

## Icons

The marks next to each model are copied from [@lobehub/icons](https://github.com/lobehub/lobe-icons) 6.21.0 and bundled in the extension. That project is MIT licensed. The copyright notice is in `src/icons/marks/NOTICES.md`. The paths and brand colors are unchanged.

A model id is matched by prefix, including the vendor in an OpenRouter-style `vendor/model` id. `gpt-` and `o3` use the OpenAI mark, `claude` uses Anthropic, `gemini` uses Google Gemini, `llama` uses Meta, `mistral` and `mixtral` use Mistral, `deepseek` uses DeepSeek, `grok` uses Grok, and `xai` uses xAI. Anything else gets a colored initial.

## Privacy

Neushua Studio has no server. API keys are stored only in `chrome.storage.local` on this device. They are sent only to the provider you call, and they are never logged. Prompts and page selections are not saved. Each request goes straight from this browser to OpenAI, Anthropic, Google Gemini, or OpenRouter. The trial record stores counts, model ids, latency, token totals, estimated cost, and your survey answer.

The extension may call only these hosts:

- `https://api.openai.com/*`
- `https://api.anthropic.com/*`
- `https://generativelanguage.googleapis.com/*`
- `https://openrouter.ai/*`

There is no remote code and no analytics server. Permissions are `sidePanel`, `storage`, `contextMenus`, `activeTab`, and `scripting`.

## Develop

Node.js 22 or newer.

```bash
npm install
npm test
npm run build
```

`npm run package` writes `neushua-studio-side-by-side.zip` with `manifest.json` at the root of the archive. Load that folder, or `dist/`, with **Load unpacked**.
