# Kyutai Moshi and the Kyutai speech family on a CPU-only 16 GB laptop, in Québec French (state as of Dec. 2026)

Research note, 2026-12-03. Network limits: kyutai.org, huggingface.co, dev.to and alphasignal.ai could not be fetched from this session, and GitHub issue search was blocked. Facts from those sites come only through search-engine snippets and are marked "(via search snippet)". They should be re-checked against the primary page when the network allows it.

## 1. Moshi (full-duplex speech-to-speech): can it run in real time on CPU with 16 GB RAM?

### Takeaway
No. No officially supported path runs Moshi on CPU, and nobody has reported a real-time CPU run. Every official backend targets a CUDA GPU (24 GB for PyTorch), Apple Metal/MLX, or CUDA/Metal for Rust/candle. The only CPU attempt found (the community port rlx-moshi) describes its CPU path as "slow". The 7B q8 checkpoint (about 8 GB) would fit in 16 GB of RAM, but a CPU cannot generate frames fast enough.

### Cited Findings
- The PyTorch backend needs "a GPU with a significant amount of memory (24GB)". The README says quantization is not supported in PyTorch but also lists experimental int8 checkpoints, which is a contradiction inside the README. — [kyutai-labs/moshi README](https://github.com/kyutai-labs/moshi)
- The Rust/candle backend uses CUDA (with `nvcc`) or `--features metal`. The README does not document a CPU-only feature. Checkpoints: int8 (`config-q8.json`) and bf16. — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi)
- MLX (macOS/Apple Silicon only) has int4, int8 and bf16 checkpoints (`-q 4` / `-q 8`), tested on a MacBook Pro M3. It does not run on Ubuntu x86. — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi)
- Latency: 160 ms theoretical, about 200 ms in practice on an **L4 GPU**. — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi); [arXiv 2410.00037](https://arxiv.org/html/2410.00037v1)
- Architecture: a 7B temporal transformer (Helium) plus a small depth transformer, with the Mimi codec at 12.5 Hz (one 80 ms frame per step). — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi); [arXiv 2410.00037](https://arxiv.org/html/2410.00037v1)
- The Candle Q8 Moshiko checkpoint is about 8 GB and bf16 is about 14 GB. The community Rust port rlx-moshi says its CPU run of the Q8 checkpoint is slow, recommends Metal, and reports about 70 ms/frame on Apple Silicon **GPU**. (via search snippet) — [docs.rs rlx-moshi](https://docs.rs/crate/rlx-moshi/0.2.9); [kyutai/moshiko-candle-q8](https://huggingface.co/kyutai/moshiko-candle-q8)
- Hugging Face Transformers has a Moshi integration, but HF recommends it only for experimentation and points to the original implementation for real-time streaming. (via search snippet) — [HF Transformers Moshi docs](https://huggingface.co/docs/transformers/model_doc/moshi.md)
- No GGUF or llama.cpp port of Moshi turned up. The only full-duplex engine on llama.cpp is llama.cpp-omni, which targets MiniCPM-o 4.5, not Moshi. — [tc-mb/llama.cpp-omni](https://github.com/tc-mb/llama.cpp-omni)

### Inferences
- Real time requires 12.5 frames per second, which leaves 80 ms per frame. Each frame needs a full forward pass of the 7B model plus several depth-transformer steps (one per codebook). An 8-bit 7B model on a laptop CPU typically decodes around 5–10 tokens/s, so it would fall short of real time by about an order of magnitude. This is an order-of-magnitude estimate, not a measurement.
- Memory: 16 GB could hold the q8 model (about 8 GB) plus Mimi. Compute is the blocker, not RAM.
- Integrated Intel or AMD graphics do not help, because there is no Vulkan, OpenVINO or ROCm backend for Moshi.

### Gaps
- I found no published real-time factor for Moshi on an x86 CPU. GitHub issue search was blocked, so the issues mentioning "cpu" were not checked.
- I could not confirm whether the candle CPU path runs `moshi-backend` at all, or whether it only works in a degraded offline mode.

## 2. Does Moshi speak or understand French? Is there a French Moshi?

### Takeaway
No. Moshi, Moshiko and Moshika are English-only conversational models. I found no official or community French Moshi fine-tune released by December 2026. Kyutai's French-capable releases are STT, TTS, Pocket TTS and Hibiki, not Moshi.

### Cited Findings
- The Moshi README does not mention French. The listed variants are Moshiko (male voice) and Moshika (female voice). — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi)
- Moshi was trained mainly in English, with fine-tuning on synthetic dialogues (more than 100,000 dialogues produced by TTS). No source mentions French training data. (via search snippet) — [arXiv 2410.00037](https://arxiv.org/html/2410.00037v1); [The Decoder](https://the-decoder.com/kyutai-releases-moshi-an-open-source-conversational-ai-assistant/)
- Kyutai's 2026 releases were Pocket TTS (Jan.), Hibiki-Zero (Feb.), MIRA, a world model (July), the small Pocket TTS models (Oct.) and AURA, a talking-head avatar model (Nov. 19, 2026). None is a French Moshi. (via search snippet) — [Kyutai blog Pocket TTS](https://kyutai.org/blog/2026-01-13-pocket-tts/); [Kyutai blog Pocket TTS small](https://kyutai.org/blog/2026-10-20-pocket-tts-small/); [AURA, emergent.sh](https://emergent.sh/news/kyutai-aura-model-streams-real-time-avatars); [MIRA on X](https://x.com/kyutai_labs/status/2074104480178503943)

### Inferences
- Even with a GPU, Moshi would not hold a conversation in Québec French.

### Gaps
- Hugging Face could not be browsed directly to rule out an obscure community "moshi-fr" fine-tune. Search returned none.

## 3. Can Moshi's "brain" be replaced by Hermes (an external LLM with tools)? What does Unmute do?

### Takeaway
Moshi cannot be split: its text "inner monologue" and its audio are produced by the same Helium 7B model, so Hermes cannot be plugged in as its brain. Kyutai's answer to that need is **Unmute**, a cascade of Kyutai STT, any OpenAI-compatible LLM and Kyutai TTS. Unmute requires a CUDA GPU with at least 16 GB VRAM, does not handle tool calls natively, and as far as I can tell speaks to the LLM through chat/completions, not `/v1/responses`. The pattern fits Merlin, but the official Unmute stack does not fit the hardware.

### Cited Findings
- In Moshi, the model predicts its own text tokens as an "inner monologue". The README does not mention any external LLM. — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi)
- Unmute wraps text LLMs with Kyutai's STT and TTS (browser ↔ websocket ↔ backend ↔ STT / LLM / TTS). TTS starts reading the LLM's response as it is being generated. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- "The Unmute backend can be used with any OpenAI compatible LLM server" (OpenRouter, Ollama, vLLM). The local default is Gemma 3 1B, and production uses GPT-OSS 120B via OpenRouter. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- Hardware: CUDA GPU with "at least 16 GB VRAM", x86_64 only, Linux or WSL. VRAM per service without Docker: LLM about 6.1 GB, STT about 2.5 GB, TTS about 5.3 GB. CPU is not supported. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- TTS latency is about 750 ms on a single L40S and about 450 ms on unmute.sh with services split across GPUs. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- Tool calls are not built in. The maintainers call them "a common requirement" and suggest wrapping vLLM in a FastAPI server that executes the tools. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- Unmute is licensed MIT. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- Unmute's French voices come from community donations and from the CML-TTS dataset (CC BY 4.0). (via search snippet) — [kyutai/tts-voices](https://huggingface.co/kyutai/tts-voices)

### Inferences
- Merlin needs the Unmute *architecture* (STT with semantic VAD, then Hermes, then streaming TTS), not the Unmute *code*. On CPU, an adapter would translate `/v1/responses` streaming events into text deltas for the TTS, and tools would stay on the Hermes side. This fits Unmute's own recommendation that the voice layer does not need to know about tools.
- Unmute's README does not mention French, but both of its speech models (stt-1b-en_fr, tts-1.6b-en_fr) are bilingual EN/FR, so French is plausible with a French system prompt. This is unconfirmed.

### Gaps
- I could not verify whether Unmute has a language switch, or how it behaves in French (the issues were not accessible).

## 4. Kyutai STT (stt-1b-en_fr, stt-2.6b-en): French, streaming, VAD, CPU

### Takeaway
stt-1b-en_fr (about 1B parameters, 0.5 s delay, built-in semantic VAD) is Kyutai's only French STT. It is streaming and fits easily in 16 GB of RAM (about 950 MB). Official deployment is GPU (Rust/CUDA), Apple (MLX/Metal) or PyTorch. `moshi-server` has a `--cpu` flag, and a WASM/CPU demo runs the model in the browser, but I found **no published CPU real-time factor**. stt-2.6b-en is English only.

### Cited Findings
- stt-1b-en_fr: English and French, about 1B parameters, 0.5 s delay, semantic VAD. stt-2.6b-en: English only, about 2.6B parameters, 2.5 s delay. — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)
- Streaming, batching and word-level timestamps are supported. An H100 handles 400 real-time streams, and an L40S handles 64 connections at RTF 3x (Rust server). — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)
- Implementations: PyTorch (moshi ≥ 0.2.6, research use), Rust `moshi-server` (production, websocket), and MLX (1B tested on an iPhone 16 Pro). — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)
- `moshi-server` has a `--cpu` flag that disables acceleration. (via search snippet) — [docs.rs moshi-server](https://docs.rs/crate/moshi-server/0.6.4/source/src/tts.rs)
- A Hugging Face Space runs stt-1b-en_fr in the browser via Rust/WASM, "entirely offline on your CPU", after downloading about 950 MB. The RTF it displays was not captured. A quantized variant exists: efficient-nlp/stt-1b-en_fr-quantized. (via search snippet) — [HF Space wasm-streaming-speech](https://huggingface.co/spaces/efficient-nlp/wasm-streaming-speech/raw/main/index.html); [efficient-nlp/stt-1b-en_fr-quantized](https://huggingface.co/efficient-nlp/stt-1b-en_fr-quantized)
- STT weights are CC-BY 4.0. Code: Python MIT, Rust Apache. — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)

### Inferences
- About 1B parameters at 12.5 Hz on a modern laptop CPU (AVX2, 8 cores) is borderline but plausible near real time, especially quantized. This is far more feasible than Moshi 7B, but it must be **measured on the target machine**.
- The model was trained on French in general (mostly European French, presumably). Its accuracy on Québec French accents and vocabulary is not documented, so it should be tested against whisper.cpp or faster-whisper large-v3-turbo.
- The semantic VAD is an asset for turn-taking, because it signals when the user has finished speaking.

### Gaps
- No measured RTF or WER for stt-1b-en_fr on an x86 CPU, and no WER at all on Québec French.

## 5. Kyutai TTS (tts-1.6b-en_fr) and Pocket TTS: French, CPU, voices

### Takeaway
**Pocket TTS is Kyutai's best match for this hardware.** It is 100M parameters, runs on CPU with 2 cores, streams with about 200 ms to the first chunk, supports voice cloning, and includes **French** (16-layer model plus a higher-quality `french_24l` variant). Measured speed is about 2.3–2.5x real time on a 4-vCPU x86 VM and about 6x on an M4. A community measurement puts French 24l at about 2.9x on a desktop CPU. tts-1.6b-en_fr (actually about 1.8B parameters) is designed for GPU, about 5.3 GB VRAM in Unmute, and has no real-time CPU benchmark. It is not realistic on this laptop.

### Cited Findings
- Pocket TTS: 100M parameters, about 6x real time on a MacBook Air M4 CPU, "Uses only 2 CPU cores", about 200 ms to the first audio chunk, audio streaming, voice cloning from a WAV file (embeddings exportable to safetensors). — [pocket-tts README](https://raw.githubusercontent.com/kyutai-labs/pocket-tts/main/README.md)
- On a cloud x86 VM with 4 vCPUs, RTF is about 2.3–2.5x on CPU versus about 6.28x on a T4 GPU. — [pocket-tts README](https://raw.githubusercontent.com/kyutai-labs/pocket-tts/main/README.md)
- Languages: English, French, German, Portuguese, Italian, Spanish, Dutch. Non-English languages have higher-quality but slower 24-layer variants. There is no regional variant (fr-CA). — [pocket-tts README](https://raw.githubusercontent.com/kyutai-labs/pocket-tts/main/README.md)
- 26 pre-made voices, including "estelle" (French), with a license per voice. Example: `uvx pocket-tts generate --language french --voice estelle`. — [pocket-tts README](https://raw.githubusercontent.com/kyutai-labs/pocket-tts/main/README.md); [dev.to review](https://dev.to/andrew-ooo/pocket-tts-review-kyutais-100m-cpu-voice-cloner-2026-40lb) (via search snippet)
- Installation: `pip install pocket-tts`, Python 3.10–3.14, PyTorch ≥ 2.5 CPU build. Standalone Linux binaries (Rust port, no Python) need AVX2, or SSE4.2 for the `-v2` archive. Community ports exist for ONNX, sherpa-onnx, PocketTTS.cpp and Candle. — [pocket-tts GitHub](https://github.com/kyutai-labs/pocket-tts)
- Timeline: tech report in Jan. 2026, a "drifting objective" variant in Sept. 2026, and small English models in Oct. 2026 (18.2M, 6.9M, 1.9M; the 18.2M model matches earlier quality). Those small models are **English only**. — [pocket-tts GitHub](https://github.com/kyutai-labs/pocket-tts); [Kyutai blog Oct. 2026](https://kyutai.org/blog/2026-10-20-pocket-tts-small/) (via search snippet)
- Pocket TTS was extended to other languages around April 2026, according to Kyutai's TTS page (via search snippet). Third-party GGUF: French comes from `french_24l`, "the only French variant Kyutai publishes", and runs at about 2.9x real time on a desktop CPU versus 5.5–6x for English (via search snippet, not Kyutai). Note that this conflicts with the README, which implies a 16-layer default plus a 24l variant. — [kyutai.org/tts](https://kyutai.org/tts/); [EryriLabs/pocket-tts-GGUF](https://huggingface.co/EryriLabs/pocket-tts-GGUF)
- License: code is MIT. The README does not state a license for the weights. One HF mirror cites CC BY 4.0, and voices carry their own licenses. — [pocket-tts GitHub](https://github.com/kyutai-labs/pocket-tts); search snippet on [EryriLabs GGUF](https://huggingface.co/EryriLabs/pocket-tts-GGUF)
- tts-1.6b-en_fr: the model card says it is actually about 1.8B parameters. Its example code loads on CUDA. Throughput is about 16 connections at RTF > 2x on an L40S. A community "CPU" demo is described as slow. (via search snippet) — [kyutai/tts-1.6b-en_fr](https://huggingface.co/kyutai/tts-1.6b-en_fr); [kyutai.org/next/tts](https://kyutai.org/next/tts); [HF Space harpalsinh8/ky](https://huggingface.co/spaces/harpalsinh8/ky/blob/33d2310e20a04295e99d626b3d871cf11fbff89d/app.py)
- MLX supports `--quantize 8/4` for the TTS (macOS only). — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)

### Inferences
- Pocket TTS French at about 2–3x real time on a laptop CPU leaves headroom, but it competes for cores with the STT and with Hermes if Hermes runs locally. Plan a core budget, for example 2 cores for TTS.
- The accent will be European French, since no fr-CA voice exists. Voice cloning from a few seconds of a **consenting** Québec speaker could bring the timbre and some of the accent closer. This is untested, because cloning carries some of the prosody, not the phonology.

### Gaps
- No official RTF for Pocket TTS French on x86, no RAM measurement, and no clear license for the weights (to verify on HF).

## 6. Hibiki / Hibiki-Zero and other 2025–2026 Kyutai releases

### Takeaway
Hibiki (2025, FR→EN) and Hibiki-Zero (Feb. 2026, 3B, FR/ES/PT/DE→EN) are simultaneous speech-to-speech **translation** models toward English. They are not useful for a French-speaking agent, and they are GPU-oriented. Other 2026 releases (MIRA, AURA) are not relevant here.

### Cited Findings
- Hibiki-Zero: arXiv Feb. 11, 2026, ICML 2026, 3B backbone. Translates FR/ES/PT/DE **to English** only. ASR-BLEU on French is 28.7 versus 23.9 for Seamless. Installs with `pip install hibiki-zero`, weights at kyutai/hibiki-zero-3b-pytorch-bf16. (via search snippet) — [arXiv 2602.11072](https://arxiv.org/html/2602.11072); [MarkTechPost](https://www.marktechpost.com/2026/02/13/kyutai-releases-hibiki-zero-a3b-parameter-simultaneous-speech-to-speech-translation-model-using-grpo-reinforcement-learning-without-any-word-level-aligned-data/)
- Original Hibiki (Feb. 2025): FR→EN only. — [Kyutai blog Hibiki](https://kyutai.org/2025/02/10/hibiki.html); [ICML 2025](https://proceedings.mlr.press/v267/labiausse25a.html)
- AURA (Nov. 19, 2026): a streaming talking-head avatar driven by audio, 1.3B, 576p at 20.7 fps on **one GPU**. MIRA (July 2026): a 5B multiplayer world model running on a B200. (via search snippet) — [techjacksolutions AURA](https://techjacksolutions.com/ai-brief/kyutai-aura-open-source-streaming-avatar-model-20-7fps/); [MIRA on X](https://x.com/kyutai_labs/status/2074104480178503943)

### Inferences
- None of these changes the verdict for Merlin.

### Gaps
- Unverified whether Kyutai released anything voice-related between Oct. and Dec. 2026 beyond AURA, because kyutai.org was inaccessible.

## 7. Licenses (code and weights)

### Takeaway
Everything is usable as free/open: code is MIT (Python, web) or Apache (Rust), and the Moshi and STT weights are CC-BY 4.0 (attribution required). Unmute is MIT. Pocket TTS code is MIT. The licenses of the Pocket TTS and TTS 1.6B weights and voices still need to be confirmed on Hugging Face.

### Cited Findings
- Moshi weights are CC-BY 4.0. Code: Python MIT, Rust Apache, client MIT. — [kyutai-labs/moshi](https://github.com/kyutai-labs/moshi)
- STT weights are CC-BY 4.0. Code: MIT and Apache. — [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)
- Unmute is MIT. — [kyutai-labs/unmute](https://github.com/kyutai-labs/unmute)
- Pocket TTS code is MIT, voices have per-voice licenses, and the weights may be CC BY 4.0 (mirror, unconfirmed). — [pocket-tts](https://github.com/kyutai-labs/pocket-tts)
- Unmute's French voices come from CML-TTS (CC BY 4.0). (via search snippet) — [kyutai/tts-voices](https://huggingface.co/kyutai/tts-voices)
- Note: the *paper* arXiv 2410.00037 v2 is labeled CC BY-NC-SA 4.0. This covers the text, not the weights. — [arXiv 2410.00037v2](https://arxiv.org/html/2410.00037v2)

### Inferences
- CC-BY 4.0 lets Merlin use the weights with attribution to Kyutai in the docs or about page.

### Gaps
- The TTS 1.6B and Pocket TTS weight licenses were not confirmed from the primary source.

## 8. Other open full-duplex or speech-to-speech models: realistic verdict for CPU and French

### Takeaway
No open full-duplex model running in real time on CPU in French was found as of Dec. 2026. The candidates are either GPU-bound (MiniCPM-o 4.5 via llama.cpp-omni, NVIDIA VoiceChat 11B, Freeze-Omni, GLM-4-Voice, LLaMA-Omni), or lack speech output in llama.cpp (Qwen3-Omni), or are mainly English or Chinese. None can delegate its reasoning to Hermes with tools. A cascade (STT, Hermes, TTS) remains the only realistic path.

### Cited Findings
- llama.cpp-omni: a full-duplex C++ engine for MiniCPM-o 4.5, split into GGUF modules. The full stack at Q4_K_M is about 8 GB, with about 9 GB peak on NVIDIA. Its memory estimates are for GPU or Apple Silicon, not CPU. — [tc-mb/llama.cpp-omni](https://github.com/tc-mb/llama.cpp-omni)
- Qwen3-Omni in llama.cpp supports audio **input** only. The Talker (speech synthesis) is not implemented, so it produces no speech. (via search snippet) — [awesomeagents.ai](https://awesomeagents.ai/news/llama-cpp-three-audio-models-48-hours/)
- NVIDIA NemotronLabs VoiceChat (Aug. 3, 2026): open full-duplex, 11B, server GPU. On Big Bench Audio it scores 38.8% versus 31.7% for Freeze-Omni. (via search snippet, secondary source) — [rits.shanghai.nyu.edu](https://rits.shanghai.nyu.edu/ai/nvidia-releases-nemotronlabs-voicechat-an-open-full-duplex-voice-model)
- A French TTS variant for CPU exists outside Kyutai: neuphonic/neutts-nano-french (not evaluated here). — [HF neutts-nano-french](https://huggingface.co/neuphonic/neutts-nano-french)

### Inferences
- From background knowledge, not re-checked this session: Sesame CSM-1B is a TTS conditioned on context, not a full-duplex model, and is English. Mini-Omni and LLaMA-Omni are English and GPU. GLM-4-Voice is Chinese/English and 9B GPU. Ultravox is speech-in/text-out (an audio encoder on Llama), so it needs a separate TTS and does not do turn-taking by itself. All of them are poor fits for CPU and French, and none plugs in Hermes as the brain.
- Recommendation for Merlin: a cascade of streaming STT (Kyutai stt-1b-en_fr if CPU speed allows, otherwise whisper.cpp or faster-whisper), then Hermes `/v1/responses` streaming, then Pocket TTS French (CPU, streaming, cloning). Turn-taking would come from the semantic VAD or an external VAD (e.g., Silero), with barge-in handled by cutting the TTS. Moshi is ruled out (CPU, English, LLM cannot be replaced).

### Gaps
- No real-time factor was measured on CPU for MiniCPM-o 4.5 or the other models. The verdicts for CSM, Mini-Omni, LLaMA-Omni, GLM-4-Voice and Ultravox come from prior knowledge, not from sources read in this session.
